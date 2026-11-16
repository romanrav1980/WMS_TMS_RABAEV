import json
from pathlib import Path
from types import SimpleNamespace
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'api/wms_api_server'))
from app.modules.transport.contracts_plan import TransportPlanError
from app.modules.transport.infrastructure import edited_plan_roads


class Var:
    def __init__(self, value=None): self.value = value
    def getvalue(self): return self.value


class Cursor:
    def __init__(self): self.calls = []
    def var(self, _type): return Var()
    def callproc(self, name, args):
        self.calls.append((name, args))
        if name == 'RRL_TT_ROUTE_API.context':
            args[2].value = json.dumps({'version': 0, 'source_hash': 'h' + str(args[0])})


ROWS = [('ST1', 'A1', 7, 0, 0), ('ST2', 'A2', 7, 0, 0), ('ST3', 'A3', 7, 0, 0)]
ORIGIN = {'depot_address': 'D'}
DURATIONS = {('D', 'A1'): 30.004, ('A1', 'A2'): 12.5, ('A2', 'D'): 40.0, ('D', 'A3'): 55.0, ('A3', 'D'): 54.0}


def test_each_trip_gets_forward_and_return_road_minutes() -> None:
    cur = Cursor()
    routes = [SimpleNamespace(stops=['ST1', 'ST2']), SimpleNamespace(stops=['ST3'])]
    edited_plan_roads.publish_route_inputs(cur, 9, routes, [101, 102], ROWS, ORIGIN, ({}, DURATIONS, 'osrm'), 'actor')
    writes = [args for name, args in cur.calls if name == 'RRL_TT_ROUTE_API.apply_input_in_fence']
    assert [args[0] for args in writes] == ['PLAN9.TT101', 'PLAN9.TT102']
    first, second = (json.loads(args[2]) for args in writes)
    assert (first['trip_id'], first['drive_min'], first['drive_back_min'], first['source_hash']) == (101, 43, 40, 'h101')
    assert (second['drive_min'], second['drive_back_min'], second['expected_version']) == (55, 54, 0)
    assert first['source_reference'] == 'osrm plan 9' and len(first['reason']) >= 8


def test_stop_at_depot_address_keeps_configured_norms() -> None:
    cur = Cursor()
    edited_plan_roads.publish_route_inputs(cur, 9, [SimpleNamespace(stops=['ST0'])], [103], [('ST0', 'D', 7, 0, 0)],
                                           ORIGIN, ({}, DURATIONS, 'osrm'), 'actor')
    assert cur.calls == []


def test_trip_count_must_match_routes() -> None:
    with pytest.raises(TransportPlanError) as error:
        edited_plan_roads.publish_route_inputs(Cursor(), 9, [SimpleNamespace(stops=['ST1'])], [], ROWS, ORIGIN,
                                               ({}, DURATIONS, 'osrm'), 'actor')
    assert error.value.code == 'PLAN_ROUTE_TRIP_MISMATCH'
