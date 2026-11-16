"""Sanitize resource errors and reveal a peer only after current scope checks."""
import re
from typing import Any
import oracledb

from ..contracts_plan import TransportPlanError

_REASONS = (
    "TT_RESOURCE_OVERLAP", "TT_RESOURCE_PEER_INTERVAL_UNKNOWN", "TT_RESOURCE_INTERVAL_REQUIRED",
    "TT_RESOURCE_COMPLETION_UNKNOWN", "TT_RESOURCE_FACT_UNKNOWN",
)
_MARKER = re.compile(r"(?<![A-Z0-9_])(" + "|".join(_REASONS) + r")(?:\:(?:(DRIVER|VEHICLE)\:)?([1-9][0-9]{0,18})(?![0-9]))?")
_MESSAGE = "Назначение отклонено: проверьте план ресурса или обратитесь к ответственному диспетчеру."


def resource_refusal(exc: Exception, gateway: Any = None, actor: str | None = None) -> TransportPlanError | None:
    if "TT_RESOURCE_" not in str(exc):
        return None
    if not exc.args or getattr(exc.args[0], "code", 0) != 20886:
        return TransportPlanError("TRANSPORT_EDIT_REJECTED", _MESSAGE, 409)
    match = _MARKER.search(str(exc))
    if not match:
        return TransportPlanError("TRANSPORT_EDIT_REJECTED", _MESSAGE, 409) if "TT_RESOURCE_" in str(exc) else None
    reason, kind, raw_trip = match.groups()
    blocker = None
    if raw_trip and gateway is not None and actor:
        try:
            with gateway.transaction("Resource refusal current access scope") as cur:
                # Match the scoped access writers: prevent concurrent rights
                # changes while deciding whether this particular ID is visible.
                cur.execute("lock table RRL_ACCESS_REV in share mode wait 5")
                result = cur.var(oracledb.DB_TYPE_CLOB)
                # Native context rechecks active actor and every warehouse, and
                # supports scoped permissions without relying on legacy groups.
                cur.callproc("RRL_TT_TIME_API.context", [int(raw_trip), actor, result])
                blocker = {"accessible": True, "trip_id": int(raw_trip)}
        except Exception:
            # Failure to establish current rights must not expose a trip ID.
            blocker = None
    resource = {"DRIVER": "driver", "VEHICLE": "vehicle"}.get(kind)
    message = ("Назначение отклонено: у ресурса есть рейс с неполным планом или неподтверждённым фактом, в том числе возможно удалённый. Проверьте доступные рейсы на Ганте или обратитесь к ответственному диспетчеру."
               if reason == "TT_RESOURCE_PEER_INTERVAL_UNKNOWN" else _MESSAGE)
    return TransportPlanError(reason, message, 409, blocker=blocker, resource=resource)
