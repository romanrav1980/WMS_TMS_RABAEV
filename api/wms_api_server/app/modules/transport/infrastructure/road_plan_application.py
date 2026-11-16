"""Resolve missing directed roads before the original plan is applied."""
from types import SimpleNamespace
from typing import Any
import httpx
from ...platform.public import read_oracle_json
from ..contracts_plan import TransportPlanError
from . import edited_plan_roads
from .planner_access import assert_order_scope


def prepare(gateway: Any, plan: int, actor: str, provider_factory: Any) -> dict | None:
    with gateway.transaction("Plan road basis READ ONLY") as cur:
        cur.execute("lock table RRL_ACCESS_REV in share mode wait 5")
        cur.execute("select PAYLOAD,APPLIED_AT from RRL_PLANNER_PLANS where ID=:id", id=plan)
        row = cur.fetchone()
        if not row:
            raise TransportPlanError("PLAN_CURRENT_SOURCE_NOT_FOUND", "План отсутствует", 404)
        payload = read_oracle_json(row[0])
        numbers = [st for route in payload.get("routes", []) for st in route.get("stops", [])]
        assert_order_scope(cur, actor, numbers)
        if row[1] is not None:
            return None
        source = edited_plan_roads.source_provider(cur, plan)
        if not source:
            return None
        routes = [SimpleNamespace(stops=r["stops"]) for r in payload["routes"]]
        numbers = [st for route in routes for st in route.stops]
        basis = edited_plan_roads.snapshot(cur, numbers)
        edited_plan_roads.check_origin(cur, plan, basis[1])
    if provider_factory is None:
        raise TransportPlanError("ROAD_PROVIDER_UNAVAILABLE", "Дорожный сервис недоступен", 503)
    try:
        costs = edited_plan_roads.calculate(*basis, provider_factory(source))
    except (ValueError, TypeError, KeyError, OSError, httpx.HTTPError) as exc:
        raise TransportPlanError("ROAD_PROVIDER_UNAVAILABLE", "Дорожный сервис не построил маршрут", 422) from exc
    return {"payload": payload, "routes": routes, "numbers": numbers, "basis": basis, "costs": costs}


def lock_check_and_publish(cur: Any, plan: int, road: dict) -> bool:
    """Return False for a committed exact replay, True after publishing the road basis."""
    cur.execute("select PAYLOAD,APPLIED_AT from RRL_PLANNER_PLANS where ID=:id for update", id=plan)
    row = cur.fetchone()
    if not row:
        raise TransportPlanError("PLAN_CURRENT_SOURCE_NOT_FOUND", "План отсутствует", 404)
    if row[1] is not None:
        return False  # Native writer verifies and returns the committed exact replay.
    if read_oracle_json(row[0]) != road["payload"]:
        raise TransportPlanError("PLAN_ROAD_INPUT_CHANGED", "План изменился; повторите расчёт", 409)
    # The native planner reserves vehicles before ST rows. Keep that order
    # while publishing the road basis so simultaneous dispatchers cannot
    # form a vehicle/ST lock cycle.
    vehicles = sorted({int(route["vehicle_id"]) for route in road["payload"]["routes"]})
    for vehicle in vehicles:
        cur.callproc("RRL_TT_RESOURCE_GUARD.lock_resources", [vehicle, vehicle, None, None])
    rows, origin = road["basis"]
    edited_plan_roads.lock_basis(cur, road["numbers"], rows, origin)
    if edited_plan_roads.snapshot(cur, road["numbers"]) != road["basis"]:
        raise TransportPlanError("PLAN_ROAD_INPUT_CHANGED", "Адреса или склад изменились; повторите расчёт", 409)
    edited_plan_roads.publish(cur, road["routes"], rows, origin, road["costs"])
    return True
