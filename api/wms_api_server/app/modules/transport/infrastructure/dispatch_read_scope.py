"""Read admission held with access-revision guard; no independent role policy."""
from typing import Any, Callable, TypeVar
import json
import oracledb
from ....transaction_gateway import TransactionGateway
from ....db import rows_as_dicts
from ..contracts_dispatch_read import DispatchReadError

T = TypeVar("T")


def trip_scope_predicate(permission: str = 'transport_dispatch_view') -> str:
    """Trusted SQL fragment, fixed TT alias; never interpolate user-supplied SQL."""
    if permission not in ('transport_dispatch_view', 'transport_dispatch_edit'):
        raise ValueError('Unsupported transport scope permission')
    return f"""(RRL_ACCESS_API.is_admin(:read_actor)=1 or
      (exists(select 1 from RRL_SBORKA_PALLETS m where m.TRANSTASK_ID=TT.ID)
       and not exists(select 1 from RRL_SBORKA_PALLETS m where m.TRANSTASK_ID=TT.ID and
        (m.WARE_ID is null or RRL_ACCESS_API.allowed(:read_actor,'{permission}','WAREHOUSE',to_char(m.WARE_ID))=0)))
      or (TT.USER_ID=:read_actor and not exists(select 1 from RRL_SBORKA_PALLETS m where m.TRANSTASK_ID=TT.ID)
          and exists(select 1 from RUSERS u where u.ID=:read_actor and nvl(u.DELETED,0)=0
           and RRL_ACCESS_API.allowed(:read_actor,'{permission}','WAREHOUSE',to_char(u.WARE_ID))=1)))"""


def begin_scoped_read(cur: Any, actor: str) -> None:
    cur.execute("lock table RRL_ACCESS_REV in share mode wait 5")
    cur.execute("""select count(*) from RUSERS u where u.ID=:actor and nvl(u.DELETED,0)=0 and
        (RRL_ACCESS_API.is_admin(:actor)=1 or exists(select 1 from RRL_ACCESS_ASSIGNMENT a
         join RRL_WARES w on to_char(w.ID)=a.SCOPE_ID
         where a.USERNAME=:actor and a.SCOPE_KIND='WAREHOUSE' and a.REVOKED_AT is null
           and a.VALID_FROM<=systimestamp and (a.VALID_UNTIL is null or a.VALID_UNTIL>systimestamp)
           and RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(w.ID))=1))""", actor=actor)
    if cur.fetchone()[0] == 1:
        return
    cur.execute("""select count(*) from RUSERS u where u.ID=:actor and nvl(u.DELETED,0)=0 and
        (RRL_ACCESS_API.is_admin(:actor)=1 or exists(select 1 from RRL_WARES w
         where RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(w.ID))=1))""", actor=actor)
    if cur.fetchone()[0] != 1:
        raise DispatchReadError("TRANSPORT_SCOPED_VIEW_REQUIRED")


def scoped_dispatch_rows(gateway: Any, sql: str, params: dict[str, Any], actor: str | None) -> list[dict[str, Any]]:
    if actor is None:
        return gateway.fetch_all(sql, params)
    try:
        with gateway.transaction("Dispatcher list scoped read") as cur:
            begin_scoped_read(cur, actor)
            cur.execute(sql, params)
            return [{key.upper(): value for key, value in row.items()} for row in rows_as_dicts(cur)]
    except oracledb.DatabaseError as error:
        raise DispatchReadError("TRANSPORT_SCOPED_READ_UNAVAILABLE", 503) from error


def scoped_driver_rows(gateway: Any, actor: str | None, sql: str, params: dict[str, Any], ids: list[int] | None = None, roster: bool = False) -> list[dict[str, Any]]:
    if actor is None:
        return gateway.fetch_all(sql, params)
    try:
        with gateway.transaction("Scoped driver directory read") as cur:
            cur.execute("lock table RRL_ACCESS_REV in share mode wait 5")
            cur.execute("select nvl(RRL_HAS_WRIGHT(ID,'transport_dispatch_view'),0),WARE_ID from RUSERS where ID=:actor and nvl(DELETED,0)=0", actor=actor)
            user = cur.fetchone()
            if not user:
                raise DispatchReadError("TRANSPORT_SCOPED_VIEW_REQUIRED")
            visible = None
            if user[0] != 1:
                if ids and not roster:
                    begin_scoped_read(cur, actor)
                    cur.execute("""select distinct TT.VODITEL_ID from RRL_TRANSPORT_TASK TT
                      where TT.VODITEL_ID in (select id from json_table(:ids,'$[*]' columns(id number path '$')))
                        and nvl(TT.DELETED,0)=0 and """ + trip_scope_predicate() + """
                        and not exists(select 1 from RRL_SBORKA_PALLETS m where m.TRANSTASK_ID=TT.ID
                          and not exists(select 1 from RRL_WARES w where w.ID=m.WARE_ID))
                        and (exists(select 1 from RRL_SBORKA_PALLETS m where m.TRANSTASK_ID=TT.ID)
                          or exists(select 1 from RUSERS u join RRL_WARES w on w.ID=u.WARE_ID where u.ID=:read_actor))""",
                      ids=json.dumps(ids), read_actor=actor)
                    visible = {int(row[0]) for row in cur.fetchall()}
                    if not set(ids).issubset(visible):
                        raise DispatchReadError("DRIVER_SCOPE_FORBIDDEN", 403)
                else:
                    cur.execute("select ID from RRL_WARES where RRL_ACCESS_API.allowed(:actor,'transport_dispatch_view','WAREHOUSE',to_char(ID))=1", actor=actor)
                    wares = [int(row[0]) for row in cur.fetchall()]
                    if not wares:
                        raise DispatchReadError("TRANSPORT_SCOPED_VIEW_REQUIRED")
                if roster:
                    candidate = "and TT.VODITEL_ID in (select id from json_table(:ids,'$[*]' columns(id number path '$')))" if ids else ""
                    binds = {'warehouses':json.dumps(wares), 'read_actor':actor, 'own_ware':user[1]}
                    if ids: binds['ids'] = json.dumps(ids)
                    cur.execute("""select distinct TT.VODITEL_ID from RRL_SBORKA_PALLETS p
                      join RRL_TRANSPORT_TASK TT on TT.ID=p.TRANSTASK_ID
                      where p.WARE_ID in (select id from json_table(:warehouses,'$[*]' columns(id number path '$')))
                        and TT.VODITEL_ID is not null and nvl(TT.DELETED,0)=0 """ + candidate + """
                        and not exists(select 1 from RRL_SBORKA_PALLETS m where m.TRANSTASK_ID=TT.ID
                          and (m.WARE_ID is null or m.WARE_ID not in (select id from json_table(:warehouses,'$[*]' columns(id number path '$')))))
                      union
                      select TT.VODITEL_ID from RRL_TRANSPORT_TASK TT where TT.USER_ID=:read_actor
                        and TT.VODITEL_ID is not null and nvl(TT.DELETED,0)=0 """ + candidate + """
                        and :own_ware in (select id from json_table(:warehouses,'$[*]' columns(id number path '$')))
                        and not exists(select 1 from RRL_SBORKA_PALLETS m where m.TRANSTASK_ID=TT.ID)""", binds)
                    visible = {int(row[0]) for row in cur.fetchall()}
                    if ids and not set(ids).issubset(visible):
                        raise DispatchReadError("DRIVER_SCOPE_FORBIDDEN", 403)
            if roster:
                cur.arraysize = 500
            cur.execute(sql, params)
            rows = rows_as_dicts(cur)
            if roster:
                return [{key.upper(): value for key, value in row.items()} for row in rows if visible is None or row['id'] in visible]
            return rows
    except oracledb.DatabaseError as error:
        raise DispatchReadError("TRANSPORT_SCOPED_READ_UNAVAILABLE", 503) from error


def guarded_trip_read(gateway: Any, task: int, actor: str, reader: Callable[[Any], T]) -> T:
    try:
        with gateway.transaction("Dispatcher object scoped read") as cur:
            begin_scoped_read(cur, actor)
            cur.execute("select count(*) from RRL_TRANSPORT_TASK TT where TT.ID=:task and " + trip_scope_predicate(),
                        task=task, read_actor=actor)
            if cur.fetchone()[0] != 1:
                raise DispatchReadError("TRANSPORT_TRIP_NOT_ACCESSIBLE", 404)
            return reader(TransactionGateway(cur))
    except oracledb.DatabaseError as error:
        raise DispatchReadError("TRANSPORT_SCOPED_READ_UNAVAILABLE", 503) from error
