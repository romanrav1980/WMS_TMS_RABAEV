"""Store and apply a demo plan atomically; the native writer remains authoritative."""
import hashlib
import json
import logging
from datetime import datetime, time
from typing import Any

import oracledb
import httpx
from ...platform.public import read_oracle_json
from ..contracts_plan import TransportPlanError
from ..contracts_sns_demo import EditedPlanApply, ExistingEditedPlanApply, SnsDemoApply
from .resource_refusal import resource_refusal
from . import edited_plan_roads
from .planner_access import assert_order_scope, scoped_metadata


def demo_plan_id(operation_id: str) -> int:
    # A collision is rejected by full payload comparison; it can never replay another request.
    return 1_000_000_000 + int.from_bytes(hashlib.sha256(operation_id.encode()).digest()[:8], "big") % 9_000_000_000


def demo_payload(body: EditedPlanApply, actor: str) -> str:
    demo = isinstance(body, SnsDemoApply)
    basis = "STRAIGHT_LINE_TRAINING" if demo else "EDITED_PLAN_UNVERIFIED"
    return json.dumps({**({"coarse_estimate_confirmed": True} if body.coarse_estimate_confirmed else {}), "solver": "sns-demo" if demo else "edited-plan", "operation_id": body.operation_id, "actor": actor,
        "source_plan_id": body.source_plan_id if isinstance(body, ExistingEditedPlanApply) else None,
        "shipment_date": body.shipment_date.isoformat(), "dock": body.dock,
        "routes": [route.model_dump() for route in body.routes],
        "explain": {"routing": {"calculation_basis": basis},
                    "operational_admission": False,
                    "warnings": ["STRAIGHT_LINE_NOT_ROAD", "DEPOT_AND_GATE_UNCONFIRMED",
                                 "DRIVER_WINDOWS_BREAKS_NOT_VALIDATED"]}},
        ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def validate_orders(cur: Any, body: EditedPlanApply) -> None:
    numbers = [st for route in body.routes for st in route.stops]
    cur.execute("""select j.st_number,count(p.st_number),
             count(case when p.stdate >= :day and p.stdate < :day + 1 then 1 end)
        from json_table(:members,'$[*]' columns(st_number varchar2(100) path '$')) j
        left join RRL_SBORKA_PALLETS p on p.ST_NUMBER=j.st_number group by j.st_number""",
        members=json.dumps(numbers, ensure_ascii=False), day=datetime.combine(body.shipment_date, time.min))
    rows = cur.fetchall()
    if len(rows) != len(numbers) or any(total == 0 or total != matching for _, total, matching in rows):
        raise TransportPlanError("SNS_DEMO_DATE_OR_ORDER_CHANGED", "Заявка отсутствует или не относится к выбранной дате", 409)


def validate_source_plan(cur: Any, body: ExistingEditedPlanApply, lock: bool = True) -> None:
    cur.execute("select PAYLOAD,PLAN_DATE,APPLIED_AT from RRL_PLANNER_PLANS where ID=:id" + (" for update" if lock else ""), id=body.source_plan_id)
    row = cur.fetchone()
    if not row or row[2] is not None or row[1].date() != body.shipment_date:
        raise TransportPlanError("EDITED_SOURCE_UNAVAILABLE", "Исходный план отсутствует, применён или относится к другой дате", 409)
    raw = row[0].read() if hasattr(row[0], "read") else row[0]
    try:
        source = json.loads(raw)["routes"]
        vehicles = {(route["vehicle_id"], route["vehicle_num"]) for route in source}
        members = [st for route in source for st in route["stops"]]
    except (ValueError, KeyError, TypeError):
        raise TransportPlanError("EDITED_SOURCE_INVALID", "Исходный план повреждён", 409)
    proposed = [st for route in body.routes for st in route.stops]
    if len(members) != len(set(members)) or set(members) != set(proposed) or vehicles != {(r.vehicle_id, r.vehicle_num) for r in body.routes}:
        raise TransportPlanError("EDITED_SOURCE_MEMBERS_CHANGED", "Можно только перераспределить заявки исходного плана между его машинами", 409)


def apply_sns_demo(gateway: Any, body: EditedPlanApply, actor: str, provider_factory: Any = None) -> dict[str, Any]:
    plan_id = demo_plan_id(body.operation_id)
    payload = demo_payload(body, actor)
    try:
        road = None
        provider_name = None
        if isinstance(body, ExistingEditedPlanApply):
            numbers = [st for route in body.routes for st in route.stops]
            with gateway.transaction("Edited plan road basis READ ONLY") as cur:
                cur.execute("lock table RRL_ACCESS_REV in share mode wait 5")
                assert_order_scope(cur, actor, numbers)
                cur.execute("select PAYLOAD from RRL_PLANNER_PLANS where ID=:id", id=plan_id)
                replay = cur.fetchone()
                provider_name = edited_plan_roads.source_provider(cur, body.source_plan_id)
                if replay is None and provider_name:
                    validate_source_plan(cur, body, lock=False)
                    road_basis = edited_plan_roads.snapshot(cur, numbers)
                    edited_plan_roads.check_origin(cur, body.source_plan_id, road_basis[1])
            if replay is None and provider_name:
                if provider_factory is None:
                    raise TransportPlanError("ROAD_PROVIDER_UNAVAILABLE", "Дорожный сервис недоступен", 503)
                try:
                    costs = edited_plan_roads.calculate(*road_basis, provider_factory(provider_name))
                except (ValueError, TypeError, KeyError, OSError, httpx.HTTPError) as exc:
                    raise TransportPlanError("ROAD_PROVIDER_UNAVAILABLE", "Дорожный сервис не построил маршрут", 422) from exc
                road = (road_basis, costs)
        transaction = (scoped_metadata(gateway, actor, road[0][1]["warehouse_id"])
                       if road else gateway.transaction("Atomic SNS demo proposal application"))
        with transaction as cur:
            if not road:
                cur.execute("lock table RRL_ACCESS_REV in share mode wait 5")
            numbers = [st for route in body.routes for st in route.stops]
            assert_order_scope(cur, actor, numbers)
            # The legacy writer ignores departure_min and performs no resource
            # admission. Refuse rather than silently saving a different plan.
            cur.execute("select count(*) from RRL_SCHEMA_MIGRATIONS where MIGRATION_ID=:id and STATUS='APPLIED'",
                        id='2026-11-11-transport-resource-admission-writers')
            if cur.fetchone()[0] != 1:
                raise TransportPlanError("PLAN_RESOURCE_ADMISSION_NOT_READY", "Проверка ресурсов и времени отправления ещё не подключена; рейсы не созданы", 409)
            cur.execute("select PAYLOAD from RRL_PLANNER_PLANS where ID=:id", id=plan_id)
            existing = cur.fetchone()
            if existing is None:
                if isinstance(body, ExistingEditedPlanApply):
                    validate_source_plan(cur, body)
                validate_orders(cur, body)
                if road:
                    previous, costs = road
                    if edited_plan_roads.source_provider(cur, body.source_plan_id) != provider_name:
                        raise TransportPlanError("EDITED_ROAD_INPUT_CHANGED", "Источник исходного плана изменился", 409)
                    for vehicle in sorted({route.vehicle_id for route in body.routes}):
                        cur.callproc("RRL_TT_RESOURCE_GUARD.lock_resources", [vehicle, vehicle, None, None])
                    edited_plan_roads.lock_basis(cur, numbers, *previous)
                    if edited_plan_roads.snapshot(cur, numbers) != previous:
                        raise TransportPlanError("EDITED_ROAD_INPUT_CHANGED", "Адреса или склад изменились; повторите расчёт", 409)
                    edited_plan_roads.publish(cur, body.routes, *previous, costs)
                try:
                    cur.execute("""insert into RRL_PLANNER_PLANS
                        (ID,PLAN_DATE,CREATED_AT,SOLVER,PAYLOAD,CREATED_BY)
                        values (:id,:day,sysdate,:solver,:payload,:actor)""",
                        id=plan_id, day=datetime.combine(body.shipment_date, time.min), payload=payload,
                        actor=actor, solver="sns-demo" if isinstance(body, SnsDemoApply) else "edited-plan")
                except oracledb.IntegrityError as exc:
                    if getattr(exc.args[0], "code", 0) != 1:
                        raise
                    cur.execute("select PAYLOAD from RRL_PLANNER_PLANS where ID=:id", id=plan_id)
                    existing = cur.fetchone()
                    if existing is None:
                        raise
            if existing is not None:
                saved = existing[0].read() if hasattr(existing[0], "read") else existing[0]
                if saved != payload:
                    raise TransportPlanError("SNS_DEMO_OPERATION_CONFLICT", "Ключ операции уже использован для другого предложения", 409)
            result = cur.var(oracledb.DB_TYPE_CLOB)
            cur.callproc("RRL_TRANSPORT_PLAN_API.apply_plan", [plan_id, datetime.combine(body.shipment_date, time.min), body.dock, actor, result])
            output = read_oracle_json(result.getvalue())
            if road and existing is None:
                edited_plan_roads.publish_route_inputs(cur, plan_id, body.routes, output["created_task_ids"], *road[0], road[1], actor)
        basis = "STRAIGHT_LINE_TRAINING" if isinstance(body, SnsDemoApply) else "EDITED_PLAN_UNVERIFIED"
        return {**output, "operation_id": body.operation_id, "calculation_basis": basis,
                "road_cost_provider": provider_name,
                "road_route_confirmed": False, "operational_admission": False}
    except oracledb.DatabaseError as exc:
        refusal = resource_refusal(exc, gateway, actor)
        if refusal is not None:
            raise refusal from exc
        code = getattr(exc.args[0], "code", 0)
        logging.getLogger(__name__).warning("Edited plan Oracle error code %s", code)
        if code == 1403:
            raise TransportPlanError("PLAN_CURRENT_SOURCE_NOT_FOUND", "План, машина или заявка отсутствует", 404) from exc
        if 20800 <= code <= 20999:
            raise TransportPlanError("PLAN_APPLICATION_REJECTED", str(exc.args[0]).split("\n", 1)[0], 403 if code == 20882 else 409) from exc
        raise TransportPlanError("SNS_DEMO_OUTCOME_UNCONFIRMED", "Повторите запрос с тем же operation_id и содержимым", 503) from exc
