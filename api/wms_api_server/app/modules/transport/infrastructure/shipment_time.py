"""Keep the dispatcher's time across legacy membership recalculation."""
from typing import Any

from ..contracts_plan import TransportPlanError


def lock_and_read_time(cursor: Any, task_id: int) -> Any:
    cursor.execute("lock table RRL_ACCESS_REV in share mode wait 5", {})
    cursor.execute("select TRANSPORT,VODITEL_ID from RRL_TRANSPORT_TASK where ID=:id", {"id": task_id})
    row = cursor.fetchone()
    if row is None:
        raise TransportPlanError("PLAN_CURRENT_SOURCE_NOT_FOUND", "Рейс не найден", 404)
    vehicle, driver = row
    vehicle_id = None
    if vehicle:
        cursor.execute("select ID from RRL_TR_VEHICLE where NUM=:num", {"num": vehicle})
        vehicle_row = cursor.fetchone()
        if vehicle_row is None:
            raise TransportPlanError("PLAN_CURRENT_SOURCE_NOT_FOUND", "Машина не найдена", 404)
        vehicle_id = vehicle_row[0]
    cursor.callproc("RRL_TT_RESOURCE_GUARD.lock_resources", [vehicle_id, vehicle_id, driver, driver])
    cursor.execute("select TRANSPORT,VODITEL_ID,SHIPMENT_TIME from RRL_TRANSPORT_TASK where ID=:id for update", {"id": task_id})
    current = cursor.fetchone()
    if current is None or current[0] != vehicle or current[1] != driver:
        raise TransportPlanError("PLAN_VEHICLE_CHANGED_RETRY", "Ресурсы рейса изменились; повторите действие", 409)
    return current[2]


def restore_time(cursor: Any, task_id: int, value: Any) -> None:
    cursor.execute("update RRL_TRANSPORT_TASK set SHIPMENT_TIME=:value where ID=:id", {"id": task_id, "value": value})
