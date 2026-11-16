"""Prepare and recheck the road basis for an edited saved plan."""
import json
import math
from types import SimpleNamespace
from typing import Any
import oracledb
from ...platform.public import read_oracle_json
from ..contracts_plan import TransportPlanError
from .planner_road_costs import live_road_costs


def source_provider(cur: Any, plan_id: int) -> str | None:
    cur.execute("select PAYLOAD from RRL_PLANNER_PLANS where ID=:id", id=plan_id)
    row = cur.fetchone()
    if not row:
        raise TransportPlanError("EDITED_SOURCE_UNAVAILABLE", "Исходный план отсутствует", 409)
    payload = read_oracle_json(row[0])
    routing = payload.get("explain", {}).get("routing", {})
    source = routing.get("used_provider") if routing.get("road_required") else routing.get("requested_source")
    return source if source in ("osrm", "valhalla") else None


def check_origin(cur: Any, plan_id: int, current: dict) -> None:
    cur.execute("select PAYLOAD from RRL_PLANNER_PLANS where ID=:id", id=plan_id)
    row = cur.fetchone()
    if not row:
        raise TransportPlanError("EDITED_SOURCE_UNAVAILABLE", "Исходный план отсутствует", 409)
    payload = read_oracle_json(row[0])
    if not any(str(st).startswith("SNSD-") for route in payload.get("routes", []) for st in route.get("stops", [])):
        return
    saved = payload.get("explain", {}).get("routing", {}).get("origin")
    keys = ("warehouse_id", "version", "depot_address", "latitude", "longitude")
    if not isinstance(saved, dict) or any(saved.get(key) != current.get(key) for key in keys):
        raise TransportPlanError("PLAN_ORIGIN_CHANGED", "Точка отправления изменилась или не сохранена в плане; повторите расчёт", 409)


def snapshot(cur: Any, numbers: list[str]) -> tuple[list[tuple], dict]:
    cur.execute("""select p.ST_NUMBER,p.ADDR,p.WARE_ID,a.SHIROTA,a.DOLGOTA
        from RRL_SBORKA_PALLETS p join RRL_ADDR a on a.ADDR=p.ADDR and nvl(a.DELETED3,0)=0
        where p.ST_NUMBER in (select n from json_table(:members,'$[*]' columns(n varchar2(100) path '$')))
        group by p.ST_NUMBER,p.ADDR,p.WARE_ID,a.SHIROTA,a.DOLGOTA order by p.ST_NUMBER""",
        members=json.dumps(numbers, ensure_ascii=False))
    rows = list(cur.fetchall())
    if len(rows) != len(numbers) or {r[0] for r in rows} != set(numbers) or len({r[2] for r in rows}) != 1:
        raise TransportPlanError("EDITED_ROAD_INPUT_CHANGED", "Проверьте заявки, адреса и склад", 409)
    out = cur.var(oracledb.DB_TYPE_CLOB)
    cur.callproc("RRL_WARE_DEPOT_API.material", [rows[0][2], out])
    return rows, read_oracle_json(out.getvalue())


def calculate(rows: list[tuple], origin: dict, provider: Any) -> tuple[dict, dict, str]:
    orders = [SimpleNamespace(addr=r[1], lat=r[3], lon=r[4]) for r in rows]
    return live_road_costs(orders, origin, provider)


def lock_basis(cur: Any, numbers: list[str], rows: list[tuple], origin: dict) -> None:
    def lock(table: str, column: str, values: list[str]) -> None:
        for start in range(0, len(values), 500):
            binds = {f"v{i}": value for i, value in enumerate(values[start:start + 500])}
            placeholders = ",".join(f":{key}" for key in binds)
            cur.execute(f"select {column} from {table} where {column} in ({placeholders}) order by {column} for update wait 5", binds)
            cur.fetchall()
    lock("RRL_SBORKA_PALLETS", "ST_NUMBER", sorted(numbers))
    lock("RRL_ADDR", "ADDR", sorted({r[1] for r in rows} | {origin["depot_address"]}))


def publish_route_inputs(cur: Any, plan_id: int, routes: list, trip_ids: list, rows: list[tuple], origin: dict,
                         costs: tuple[dict, dict, str], actor: str) -> None:
    """Store each new trip's road minutes so its operations and resource interval include driving."""
    if len(trip_ids) != len(routes):
        raise TransportPlanError("PLAN_ROUTE_TRIP_MISMATCH", "Число рейсов не совпадает с маршрутами плана", 409)
    _, durations, provider = costs
    by_st = {row[0]: row[1] for row in rows}
    depot = origin["depot_address"]
    for route, trip in zip(routes, trip_ids):
        addresses = [depot] + [by_st[st] for st in route.stops]
        # Whole minutes, rounded up: operation norms and API times have minute precision.
        drive = math.ceil(sum(durations[(a, b)] for a, b in zip(addresses, addresses[1:]) if a != b))
        back = math.ceil(durations[(addresses[-1], depot)]) if addresses[-1] != depot else 0
        if drive <= 0 or back <= 0:
            continue  # A stop at the depot address has no road leg; configured norms remain.
        context = cur.var(oracledb.DB_TYPE_CLOB)
        cur.callproc("RRL_TT_ROUTE_API.context", [trip, actor, context])
        current = read_oracle_json(context.getvalue())
        body = json.dumps({"trip_id": trip, "expected_version": current["version"], "source_hash": current["source_hash"],
                           "drive_min": drive, "drive_back_min": back, "source_reference": f"{provider} plan {plan_id}",
                           "reason": "Дорожное время применённого плана"}, ensure_ascii=False)
        result = cur.var(oracledb.DB_TYPE_CLOB)
        cur.callproc("RRL_TT_ROUTE_API.apply_input_in_fence", [f"PLAN{plan_id}.TT{trip}", actor, body, result])


def publish(cur: Any, routes: list, rows: list[tuple], origin: dict, costs: tuple[dict, dict, str]) -> None:
    distances, durations, provider = costs
    by_st = {row[0]: row[1] for row in rows}
    depot = origin["depot_address"]
    pairs = set()
    for route in routes:
        addresses = [depot] + [by_st[st] for st in route.stops] + [depot]
        pairs.update((a, b) for a, b in zip(addresses, addresses[1:]) if a != b)
    binds = [dict(a=a, b=b, km=distances[(a, b)], minutes=durations[(a, b)], provider=provider) for a, b in sorted(pairs)]
    if binds:
        cur.executemany("""merge into RRL_ADDR_DISTANCE_MATRIX m using(select :a A,:b B from dual)s
            on(m.FROM_ADDR=s.A and m.TO_ADDR=s.B)
            when matched then update set DISTANCE_KM=:km,DURATION_MIN=:minutes,DURATION_BASIS='ROAD_PROFILE_ESTIMATE',SOURCE=:provider,UPDATED_AT=sysdate
            when not matched then insert(FROM_ADDR,TO_ADDR,DISTANCE_KM,DURATION_MIN,DURATION_BASIS,SOURCE,UPDATED_AT)
            values(:a,:b,:km,:minutes,'ROAD_PROFILE_ESTIMATE',:provider,sysdate)""", binds)
