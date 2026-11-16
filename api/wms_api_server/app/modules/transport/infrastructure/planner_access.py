"""Current warehouse-scoped admission for planner reads and jobs."""
import json
from datetime import date, timedelta
from contextlib import contextmanager
from collections.abc import Iterator
from typing import Any, Callable
import oracledb
from ..contracts_dispatch_read import DispatchReadError
from ..contracts_plan import TransportPlanError


def assert_order_scope(cur: Any, actor: str, numbers: list[str]) -> None:
    """Recheck every current physical row, including mixed-warehouse STs."""
    cur.execute("""select p.ST_NUMBER,count(*),sum(case when u.ID is not null
      and RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(p.WARE_ID))=1
      and RRL_ACCESS_API.allowed(:actor,'transport_dispatch_edit','WAREHOUSE',to_char(p.WARE_ID))=1
      then 0 else 1 end)
      from RRL_SBORKA_PALLETS p left join RUSERS u on u.ID=:actor and nvl(u.DELETED,0)=0
      where p.ST_NUMBER in (select st from json_table(:members,'$[*]' columns(st varchar2(100) path '$')))
      group by p.ST_NUMBER""", actor=actor, members=json.dumps(numbers, ensure_ascii=False))
    rows = cur.fetchall()
    if not numbers or {str(row[0]) for row in rows} != set(numbers) or any(row[1] == 0 or row[2] != 0 for row in rows):
        raise TransportPlanError("PLAN_CURRENT_WARE_ACTOR_REQUIRED", "Нет доступа ко всем складам выбранных заявок", 403)


@contextmanager
def scoped_metadata(gateway: Any, actor: str, ware: int) -> Iterator[Any]:
    # The compose guard opens the same transport metadata fence and marks this
    # transaction as its owner, which RRL_TT_ROUTE_API.apply_input_in_fence requires.
    with gateway.transaction("Atomic transport road plan") as cur:
        cur.callproc("RRL_TT_COMPOSE_GUARD.begin_change", [actor, ware])
        try:
            yield cur
        finally:
            cur.callproc("RRL_TT_COMPOSE_GUARD.end_change", [])


def _begin(cur: Any, actor: str, known_warehouses: bool = False) -> None:
    cur.execute("lock table RRL_ACCESS_REV in share mode wait 5")
    if known_warehouses:
        return
    cur.execute("""select case when RRL_ACCESS_API.is_admin(:actor)=1 then 1
      when RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(WARE_ID))=1 then 1
      when exists(select 1 from RRL_WARES w where RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(w.ID))=1) then 1 else 0 end
      from RUSERS where ID=:actor and nvl(DELETED,0)=0""", actor=actor)
    row = cur.fetchone()
    if not row or row[0] != 1:
        raise DispatchReadError("TRANSPORT_SCOPED_VIEW_REQUIRED")


def _allowed(cur: Any, actor: str, requested: list[int] | None, edit: bool) -> list[int]:
    if requested is not None:
        if len(set(requested)) > 200: raise DispatchReadError("PLANNER_SELECT_UP_TO_200_WAREHOUSES", 422)
        cur.execute("""select j.id,(select count(*) from RRL_WARES w where w.ID=j.id),
          RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(j.id)),
          case when :edit=1 then RRL_ACCESS_API.allowed(:actor,'transport_dispatch_edit','WAREHOUSE',to_char(j.id)) else 1 end
          from json_table(:ids,'$[*]' columns(id number path '$')) j""", actor=actor, edit=int(edit), ids=json.dumps(sorted(set(requested))))
        allowed = [int(row[0]) for row in cur.fetchall() if row[1] == 1 and row[2] == 1 and row[3] == 1]
    else:
        cur.execute("""select w.ID from RRL_WARES w where
          RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(w.ID))=1
          and (:edit=0 or RRL_ACCESS_API.allowed(:actor,'transport_dispatch_edit','WAREHOUSE',to_char(w.ID))=1)
          order by w.ID""", actor=actor, edit=int(edit))
        allowed = [int(row[0]) for row in cur.fetchall()]
    if not allowed or (requested is not None and set(requested) != set(allowed)):
        raise DispatchReadError("PLANNER_WAREHOUSE_SCOPE_FORBIDDEN")
    if len(allowed) > 200:
        raise DispatchReadError("PLANNER_SELECT_UP_TO_200_WAREHOUSES", 422)
    return allowed


def allowed_warehouses(gateway: Any, actor: str, requested: list[int] | None = None, edit: bool = False) -> list[int]:
    try:
        with gateway.transaction("Planner warehouse scope") as cur:
            _begin(cur, actor, bool(requested))
            return _allowed(cur, actor, requested, edit)
    except oracledb.DatabaseError as exc:
        raise DispatchReadError("TRANSPORT_SCOPED_READ_UNAVAILABLE", 503) from exc


def scoped_order_read(gateway: Any, actor: str, requested: list[int] | None, reader: Callable) -> list[dict]:
    try:
        with gateway.transaction("Scoped planner orders") as cur:
            _begin(cur, actor, bool(requested))
            return reader(cur, _allowed(cur, actor, requested, False))
    except oracledb.DatabaseError as exc:
        raise DispatchReadError("TRANSPORT_SCOPED_READ_UNAVAILABLE", 503) from exc


def search_warehouses(gateway: Any, actor: str, query: str, after: int, limit: int) -> dict:
    escaped = query.strip().upper().replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
    try:
        with gateway.transaction("Planner warehouse search") as cur:
            _begin(cur, actor)
            rows = []
            cursor = after
            while len(rows) <= limit:
                cur.execute("""select ID,NAME from RRL_WARES where ID>:after
                  and (:empty=1 or upper(NAME) like :pattern escape '\\' or to_char(ID) like :pattern escape '\\')
                  order by ID fetch first 50 rows only""", after=cursor, empty=int(not escaped), pattern='%'+escaped+'%')
                candidates = cur.fetchall()
                if not candidates: break
                cur.execute("""select j.id from json_table(:ids,'$[*]' columns(id number path '$')) j
                  where RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(j.id))=1""",
                  ids=json.dumps([int(r[0]) for r in candidates]), actor=actor)
                authorized = {int(r[0]) for r in cur.fetchall()}
                rows.extend((int(r[0]), str(r[1] or '')) for r in candidates if int(r[0]) in authorized)
                cursor = int(candidates[-1][0])
                if len(candidates)<50: break
            return {"items":[{"id":r[0],"name":r[1]} for r in rows[:limit]], "next_after_id":rows[limit-1][0] if len(rows)>limit else None}
    except oracledb.DatabaseError as exc:
        raise DispatchReadError("TRANSPORT_SCOPED_READ_UNAVAILABLE", 503) from exc


def scoped_sns_directory(gateway: Any, actor: str, entries: dict, warehouse: int | None = None, day: date | None = None) -> dict:
    """A number is visible only when every current physical row is in scope."""
    if not isinstance(entries, dict):
        raise DispatchReadError("SNS_DIRECTORY_INVALID", 503)
    if day is not None and warehouse is None:
        raise DispatchReadError("PLANNER_WAREHOUSE_REQUIRED", 422)
    if day == date.max:
        raise DispatchReadError("PLANNER_DATE_OUT_OF_RANGE", 422)
    try:
        with gateway.transaction("SNS coordinate scoped read") as cur:
            _begin(cur, actor, warehouse is not None)
            cur.execute("select RRL_ACCESS_API.is_admin(:actor) from dual", actor=actor)
            if cur.fetchone()[0] == 1 and warehouse is None:
                return entries
            warehouses = json.dumps(_allowed(cur, actor, [warehouse] if warehouse is not None else None, False))
            if day is not None:
                cur.execute("""select distinct ST_NUMBER from RRL_SBORKA_PALLETS
                  where WARE_ID=:warehouse and STDATE>=:start_day and STDATE<:end_day and ST_NUMBER is not null""",
                  warehouse=warehouse, start_day=day, end_day=day + timedelta(days=1))
                keys = [str(row[0]) for row in cur.fetchall() if str(row[0]) in entries]
            else:
                keys = list(entries)
            allowed: set[str] = set()
            for start in range(0, len(keys), 500):
                cur.execute("""select p.ST_NUMBER from RRL_SBORKA_PALLETS p
                  where p.ST_NUMBER in (select st from json_table(:ids,'$[*]' columns(st varchar2(100) path '$')))
                  group by p.ST_NUMBER having count(*)>0 and
                  sum(case when p.WARE_ID is null or p.WARE_ID not in (select id from json_table(:warehouses,'$[*]' columns(id number path '$'))) then 1 else 0 end)=0""",
                  ids=json.dumps(keys[start:start+500], ensure_ascii=False), warehouses=warehouses)
                allowed.update(str(row[0]) for row in cur.fetchall())
            return {key: value for key, value in entries.items() if key in allowed}
    except oracledb.DatabaseError as exc:
        raise DispatchReadError("TRANSPORT_SCOPED_READ_UNAVAILABLE", 503) from exc


def save_scoped_plan(gateway: Any, actor: str, orders: list[Any], params: dict) -> None:
    expected = {o.st_number: o.ware_id for o in orders}
    if len(expected) != len(orders) or not expected:
        raise DispatchReadError("PLANNER_ORDER_SCOPE_CHANGED", 409)
    try:
        with gateway.transaction("Save scoped planner result") as cur:
            cur.execute("lock table RRL_ACCESS_REV in share mode wait 5")
            cur.execute("""select p.ST_NUMBER,p.WARE_ID,
              RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(p.WARE_ID)),
              RRL_ACCESS_API.allowed(:actor,'transport_dispatch_edit','WAREHOUSE',to_char(p.WARE_ID))
              from RRL_SBORKA_PALLETS p where p.ST_NUMBER in
              (select st from json_table(:ids,'$[*]' columns(st varchar2(100) path '$')))""",
              actor=actor, ids=json.dumps(list(expected), ensure_ascii=False))
            rows = cur.fetchall()
            if {str(row[0]) for row in rows} != set(expected) or any(
                row[1] != expected.get(str(row[0])) or row[2] != 1 or row[3] != 1 for row in rows
            ):
                raise DispatchReadError("PLANNER_ORDER_SCOPE_CHANGED", 403)
            cur.execute("""insert into RABAEV.RRL_PLANNER_PLANS(ID,PLAN_DATE,CREATED_AT,SOLVER,SCORE,PAYLOAD)
                values(:plan_id,:plan_date,sysdate,:solver,:score,:plan_json)""", params)
    except oracledb.DatabaseError as exc:
        raise DispatchReadError("TRANSPORT_SCOPED_READ_UNAVAILABLE", 503) from exc


def assert_job_access(gateway: Any, actor: str, job: Any) -> dict | None:
    if not job.owner or job.owner != actor or not job.warehouses:
        raise DispatchReadError("PLANNER_JOB_NOT_FOUND", 404)
    result = job.result
    try:
        with gateway.transaction("Planner job scoped read") as cur:
            _begin(cur, actor, True)
            try: _allowed(cur, actor, list(job.warehouses), True)
            except DispatchReadError as exc: raise DispatchReadError("PLANNER_JOB_SCOPE_FORBIDDEN", exc.status) from exc
            if not result:
                return result
            stops = [s for route in result.get('routes', []) for s in route.get('stops', [])]
            numbers = {str(s['st_number']) for s in stops} | set(result.get('unassigned_sts', []))
            if not numbers:
                return result
            cur.execute("""select p.ST_NUMBER,p.WARE_ID,
              RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(p.WARE_ID)),
              RRL_ACCESS_API.allowed(:actor,'transport_dispatch_edit','WAREHOUSE',to_char(p.WARE_ID))
              from RRL_SBORKA_PALLETS p where p.ST_NUMBER in
              (select st from json_table(:ids,'$[*]' columns(st varchar2(100) path '$')))""",
              actor=actor, ids=json.dumps(sorted(numbers), ensure_ascii=False))
            rows = cur.fetchall()
            expected = {str(s['st_number']): s['ware_id'] for s in stops}
            if {str(r[0]) for r in rows} != numbers or any(r[1] not in job.warehouses or r[2] != 1 or r[3] != 1 or (str(r[0]) in expected and r[1] != expected[str(r[0])]) for r in rows):
                raise DispatchReadError("PLANNER_JOB_SCOPE_FORBIDDEN")
            return result
    except oracledb.DatabaseError as exc:
        raise DispatchReadError("TRANSPORT_SCOPED_READ_UNAVAILABLE", 503) from exc
