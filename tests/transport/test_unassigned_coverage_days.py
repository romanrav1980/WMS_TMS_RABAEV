from contextlib import contextmanager
from datetime import date
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'api/wms_api_server'))
from app.modules.transport.infrastructure import coverage


class Cursor:
    def __init__(self, rows): self.rows = rows
    def execute(self, *_args, **_kwargs): pass
    def fetchall(self): return self.rows


class Gateway:
    def __init__(self, rows): self.cursor = Cursor(rows)
    @contextmanager
    def transaction(self, _name): yield self.cursor


def test_week_has_seven_days_with_confirmed_zeroes(monkeypatch) -> None:
    monkeypatch.setattr(coverage, 'begin_scoped_read', lambda *_: None)
    service = coverage.Coverage(Gateway([('2026-11-17', 3)]))
    assert service.unassigned(date(2026, 11, 16), 'actor') == [
        {'date': '2026-11-16', 'unassigned': 0}, {'date': '2026-11-17', 'unassigned': 3},
        {'date': '2026-11-18', 'unassigned': 0}, {'date': '2026-11-19', 'unassigned': 0},
        {'date': '2026-11-20', 'unassigned': 0}, {'date': '2026-11-21', 'unassigned': 0},
        {'date': '2026-11-22', 'unassigned': 0}]
