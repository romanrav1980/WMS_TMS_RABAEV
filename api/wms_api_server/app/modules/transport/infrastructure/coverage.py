"""Bounded, warehouse-scoped count of unassigned dispatch orders."""
from datetime import date, timedelta
from typing import Any
import oracledb
from ..contracts_dispatch_read import DispatchReadError
from .dispatch_read_scope import begin_scoped_read, scoped_dispatch_rows, trip_scope_predicate

# Exact fixtures recorded in fact_resource_20261111_204423.json, on RABAEV/ORCL.
# A matching-looking name alone does not establish provenance.
_QA_TRIPS = {
    trip: tag + str(index)
    for tag, trips in (
        ("QFT3911DB50", (880531353, 880531355, 880531357, 880531359)),
        ("QFTA059E56C", (880202087, 880202089, 880202091, 880202093)),
        ("QFTEB8C22B6", (880312617, 880312619, 880312621, 880312623)),
    )
    for index, trip in enumerate(trips)
}


class Coverage:
    def __init__(self, gateway: Any) -> None:
        self.gateway = gateway

    def deleted_fact_resources(self, actor: str) -> list[dict[str, Any]]:
        # A deleted trip may have lost its membership on cancellation. Without
        # warehouse evidence, only an administrator can inspect its identity.
        rows = scoped_dispatch_rows(self.gateway, """select TT.ID, TT.VODITEL_ID, TT.TRANSPORT, TT.PRIMECHANIE,
            sys_context('USERENV','CURRENT_SCHEMA') DB_SCHEMA, sys_context('USERENV','DB_NAME') DB_NAME,
            to_char(min(O.FACT_START),'YYYY-MM-DD HH24:MI') FACT_START,
            to_char(max(O.FACT_END),'YYYY-MM-DD HH24:MI') FACT_END,
            sum(case when O.FACT_START is not null and O.FACT_END is null then 1 else 0 end) OPEN_FACTS
          from RRL_TRANSPORT_TASK TT join (
            select TT_ID,FACT_START,FACT_END from RRL_TT_OPERATIONS where FACT_START is not null or FACT_END is not null
            union all select TT_ID,FACT_START,FACT_END from RRL_TT_SEGMENT_FACT) O on O.TT_ID=TT.ID
          where nvl(TT.DELETED,0)<>0 and (TT.VODITEL_ID is not null or TT.TRANSPORT is not null)
            and RRL_ACCESS_API.is_admin(:read_actor)=1
          group by TT.ID, TT.VODITEL_ID, TT.TRANSPORT, TT.PRIMECHANIE
          order by TT.ID fetch first 501 rows only""", {"read_actor": actor}, actor)
        if len(rows) > 500:
            raise DispatchReadError("GANTT_DELETED_FACT_BOUND", 422)
        return [{"trip_id": int(row["ID"]), "driver_id": row["VODITEL_ID"], "vehicle": row["TRANSPORT"],
                 "fact_start": row["FACT_START"], "fact_end": row["FACT_END"], "open_facts": int(row["OPEN_FACTS"] or 0),
                 "test_fixture": row["DB_SCHEMA"] == "RABAEV" and row["DB_NAME"] == "ORCL"
                   and _QA_TRIPS.get(int(row["ID"])) == row["TRANSPORT"]
                   and row["PRIMECHANIE"] == str(row["TRANSPORT"] or "")[:-1]} for row in rows]

    def segment_fact_resources(self, start: date, days: int, actor: str) -> list[dict[str, Any]]:
        if not 1 <= days <= 60:
            raise DispatchReadError("GANTT_RANGE_INVALID", 422)
        rows = scoped_dispatch_rows(self.gateway, f"""select TT.ID,TT.TRANSPORT,TT.VODITEL_ID,
            to_char(F.FACT_START,'YYYY-MM-DD HH24:MI:SS') FACT_START,
            to_char(F.FACT_END,'YYYY-MM-DD HH24:MI:SS') FACT_END,
            to_char((select min(O.PLAN_START) from RRL_TT_OPERATIONS O where O.TT_ID=TT.ID),'YYYY-MM-DD HH24:MI:SS') PLAN_START,
            to_char((select max(O.PLAN_END) from RRL_TT_OPERATIONS O where O.TT_ID=TT.ID),'YYYY-MM-DD HH24:MI:SS') PLAN_END
          from RRL_TRANSPORT_TASK TT join RRL_TT_SEGMENT_FACT F on F.TT_ID=TT.ID
          where nvl(TT.DELETED,0)=0 and {trip_scope_predicate()} and F.FACT_START<:end_day
            and (F.FACT_END is null or F.FACT_END>:start_day or F.FACT_START>=:start_day)
          order by TT.ID,F.SEGMENT_NO fetch first 2001 rows only""",
          {"start_day":start,"end_day":start+timedelta(days=days),"read_actor":actor},actor)
        if len(rows)>2000:
            raise DispatchReadError("GANTT_SEGMENT_FACT_BOUND",422)
        return [{"vehicle_num":row["TRANSPORT"] or "", "operations":[{"tt_id":int(row["ID"]), "driver_id":row["VODITEL_ID"],
                "plan_start":row["PLAN_START"],"plan_end":row["PLAN_END"],"fact_start":row["FACT_START"],"fact_end":row["FACT_END"]}]} for row in rows]

    def unplanned_resources(self, start: date, days: int, actor: str) -> list[dict[str, Any]]:
        if not 1 <= days <= 60:
            raise DispatchReadError("GANTT_RANGE_INVALID", 422)
        rows = scoped_dispatch_rows(self.gateway, f"""with candidates as (
            select /*+ materialize */ TT.ID from RRL_TRANSPORT_TASK TT
            where nvl(TT.DELETED,0)=0 and (TT.CONDITION is null or TT.CONDITION<>'Отменён')
              and (TT.VODITEL_ID is not null or TT.TRANSPORT is not null)
              and TT.SHIPMENT_DATE>=:start_day and TT.SHIPMENT_DATE<:end_day
            union
            select TT.ID from RRL_TT_OPERATIONS V join RRL_TRANSPORT_TASK TT on TT.ID=V.TT_ID
            where V.PLAN_START<:end_day and V.PLAN_END>:start_day and nvl(TT.DELETED,0)=0
              and (TT.CONDITION is null or TT.CONDITION<>'Отменён')
              and (TT.VODITEL_ID is not null or TT.TRANSPORT is not null)
          ), ops as (
            select O.TT_ID, min(O.PLAN_START) MIN_START,
              max(case when O.PLAN_START is null or O.PLAN_END is null or O.PLAN_END<O.PLAN_START then 1 else 0 end) INCOMPLETE
            from RRL_TT_OPERATIONS O join candidates C on C.ID=O.TT_ID group by O.TT_ID
          )
          select TT.ID, TT.VODITEL_ID,
            trim(D.F || ' ' || D.I || ' ' || D.O) DRIVER_NAME, TT.TRANSPORT,
            to_char(coalesce(TT.SHIPMENT_DATE,ops.MIN_START),'YYYY-MM-DD') SHIPMENT_DAY
            from candidates C join RRL_TRANSPORT_TASK TT on TT.ID=C.ID
            left join ops on ops.TT_ID=TT.ID left join RRL_TR_VODITEL D on D.ID=TT.VODITEL_ID
            where {trip_scope_predicate()} and (ops.TT_ID is null or ops.INCOMPLETE=1)
            order by TT.SHIPMENT_DATE,TT.ID fetch first 501 rows only""",
            {"start_day": start, "end_day": start + timedelta(days=days), "read_actor": actor}, actor)
        if len(rows) > 500:
            raise DispatchReadError("GANTT_UNPLANNED_BOUND", 422)
        return [{"trip_id": int(row["ID"]), "driver_id": row["VODITEL_ID"],
                 "driver_name": row["DRIVER_NAME"], "vehicle": row["TRANSPORT"],
                 "shipment_day": row["SHIPMENT_DAY"]} for row in rows]

    def unassigned(self, start: date, actor: str) -> list[dict[str, Any]]:
        try:
            with self.gateway.transaction("Seven-day unassigned order coverage") as cursor:
                begin_scoped_read(cursor, actor)
                cursor.execute("""select to_char(day,'YYYY-MM-DD'), count(*) from (
                    select trunc(p.STDATE) day, p.ST_NUMBER, p.ADDR, p.WARE_ID
                    from RRL_SBORKA_PALLETS p
                    where p.STDATE >= :start_day and p.STDATE < :end_day
                      and p.CONDITION <> 2 and p.TRANSTASK_ID is null
                      and exists (select 1 from RRL_SBORKA_PALLET_ROWS r where r.PALLET_UID=p.PALLET_UID)
                      and (RRL_ACCESS_API.is_admin(:actor)=1 or
                           (p.WARE_ID is not null and RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(p.WARE_ID))=1))
                    group by trunc(p.STDATE),p.ST_NUMBER,p.ADDR,p.WARE_ID
                  ) group by day order by day""", {"start_day": start, "end_day": start + timedelta(days=7), "actor": actor})
                counts = {row[0]: int(row[1]) for row in cursor.fetchall()}
            # The UI requires all seven days; a day without unassigned orders is a confirmed zero.
            days = [(start + timedelta(days=offset)).isoformat() for offset in range(7)]
            return [{"date": day, "unassigned": counts.get(day, 0)} for day in days]
        except oracledb.DatabaseError as error:
            raise DispatchReadError("TRANSPORT_COVERAGE_UNAVAILABLE", 503) from error
