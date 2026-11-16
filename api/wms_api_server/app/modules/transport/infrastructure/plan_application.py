"""One Oracle transaction; existing plan/native trip/member writers, no stock posting."""
from datetime import date
from typing import Any
import oracledb
from ...platform.public import read_oracle_json

from ..contracts_plan import TransportPlanError
from .shipment_time import lock_and_read_time, restore_time
from .resource_refusal import resource_refusal
from .planner_access import scoped_metadata
from . import edited_plan_roads, road_plan_application

def apply_existing_plan(gateway: Any,plan: int,shipment_day: date,dock: str|None,actor: str,provider_factory: Any = None) -> dict[str,Any]:
    try:
        road=road_plan_application.prepare(gateway,plan,actor,provider_factory)
        transaction=(scoped_metadata(gateway,actor,road["basis"][1]["warehouse_id"])
                     if road else gateway.transaction("Atomic existing transport plan application"))
        with transaction as cur:
            fresh=bool(road) and road_plan_application.lock_check_and_publish(cur,plan,road)
            result=cur.var(oracledb.DB_TYPE_CLOB)
            cur.callproc("RRL_TRANSPORT_PLAN_API.apply_plan",[plan,shipment_day,dock,actor,result])
            output=read_oracle_json(result.getvalue())
            if fresh:
                rows,origin=road["basis"]
                edited_plan_roads.publish_route_inputs(cur,plan,road["routes"],output["created_task_ids"],rows,origin,road["costs"],actor)
            return output
    except oracledb.DatabaseError as exc:
        refusal=resource_refusal(exc,gateway,actor)
        if refusal is not None:raise refusal from exc
        code=getattr(exc.args[0],"code",0)
        if code==1403:raise TransportPlanError("PLAN_CURRENT_SOURCE_NOT_FOUND","План, машина или СТ отсутствует",404) from exc
        if 20800<=code<=20999:raise TransportPlanError("PLAN_APPLICATION_REJECTED",str(exc.args[0]).split("\n",1)[0],403 if code==20882 else 409) from exc
        raise TransportPlanError("PLAN_APPLICATION_UNCONFIRMED","Повторите применение того же плана с исходными параметрами",503) from exc

def assign_validated_sts(gateway: Any,trip: int,numbers: list[str],actor: str) -> dict[str,Any]:
    import json
    selected=sorted(set(numbers))
    if not 1<=len(selected)<=200:raise TransportPlanError("PLAN_SELECT_1_200_STS","Выберите от1 до200 СТ")
    try:
        with gateway.transaction("Shared manual transport plan validation and ST assignment")as cur:
            shipment_time = lock_and_read_time(cur, trip)
            cur.execute("select distinct WARE_ID from RRL_SBORKA_PALLETS where TRANSTASK_ID=:id", {"id":trip})
            for (ware,) in cur.fetchall():
                cur.callproc("RRL_TRANSPORT_PLAN_RULES.assert_actor", [actor, ware])
            cur.execute("""select (select count(*) from RRL_TT_HU_LOAD_FACT where TT_ID=:id and STATUS in ('LOADED','DEPARTED'))+
                (select count(*) from RRL_TT_OPERATIONS where TT_ID=:id and OPERATION_CODE='LOADING' and (FACT_START is not null or FACT_END is not null)) from dual""", {"id":trip})
            if cur.fetchone()[0]:
                raise TransportPlanError("TT_MEMBERSHIP_LOADING_STARTED","Погрузка рейса уже началась. Изменить состав этого рейса нельзя.",409)
            result=cur.var(oracledb.DB_TYPE_CLOB)
            cur.callproc("RRL_TRANSPORT_PLAN_API.assign_sts",[trip,json.dumps(selected,ensure_ascii=False),actor,result])
            restore_time(cur, trip, shipment_time)
            return read_oracle_json(result.getvalue())
    except oracledb.DatabaseError as exc:
        refusal=resource_refusal(exc,gateway,actor)
        if refusal is not None:raise refusal from exc
        code=getattr(exc.args[0],"code",0)
        if code==20886 and "TT_MEMBERSHIP_LOADING_STARTED" in str(exc):
            raise TransportPlanError("TT_MEMBERSHIP_LOADING_STARTED","Погрузка рейса уже началась. Изменить состав этого рейса нельзя.",409) from exc
        if code==1403:raise TransportPlanError("PLAN_CURRENT_SOURCE_NOT_FOUND","Действующий рейс, машина или СТ отсутствует",404) from exc
        if 20800<=code<=20999:raise TransportPlanError("PLAN_ASSIGNMENT_REJECTED",str(exc.args[0]).split("\n",1)[0],403 if code==20882 else 409) from exc
        raise TransportPlanError("PLAN_ASSIGNMENT_UNCONFIRMED","Повторите назначение того же набора СТ",503) from exc
