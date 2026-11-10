"""
test_sprint18_functional.py — Functional completeness tests for Sprint 18.

Sprint 18 scope: billing — price management
  - POST /tasks/{id}/recalculate-price  — calls Oracle stoim_tt, returns price
  - PATCH /tasks/{id}/price             — manual price override
  - DELETE /billing/orders/{id}/tasks/{tt_id} — unlink task from billing order

Run:
    pytest tests/transport/test_sprint18_functional.py -v
"""

from __future__ import annotations

import os
import pytest
import requests
from datetime import date

BASE_URL = os.environ.get("TMS_API_BASE_URL", "http://127.0.0.1:8088")
AUTH = ("admin", "admin123")
TODAY = date.today().isoformat()
BILLING_FIXTURE_FROM = "2010-06-08"
BILLING_FIXTURE_TO = "2010-06-08"


@pytest.fixture(scope="session")
def api():
    s = requests.Session()
    s.auth = AUTH
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def task_id(api):
    """Get an existing task ID (any open task)."""
    r = api.get(
        f"{BASE_URL}/api/admin/transport/tasks",
        params={"date_from": BILLING_FIXTURE_FROM, "date_to": BILLING_FIXTURE_TO},
    )
    assert r.status_code == 200, r.text
    task = next(
        (
            row for row in r.json()
            if row.get("VODITEL_ID") and row.get("TK_NAME")
            and float(row.get("PRICE") or 0) > 0
        ),
        None,
    )
    assert task, "No billable task in Sprint 18 fixture"
    return int(task["ID"])


@pytest.fixture(scope="session")
def billing_order_with_task(api, task_id):
    """Create a billing order linked to a task."""
    r_tasks = api.get(
        f"{BASE_URL}/api/admin/transport/tasks",
        params={
            "date_from": BILLING_FIXTURE_FROM,
            "date_to": BILLING_FIXTURE_TO,
            "no_payments_only": True,
        },
    )
    if r_tasks.status_code != 200:
        pytest.skip("Cannot get billable tasks")
    task = next(
        (
            row
            for row in r_tasks.json()
            if row.get("VODITEL_ID")
            and row.get("TK_NAME")
            and float(row.get("PRICE") or 0) > 0
            and not row.get("PAY_ORDER_ID")
        ),
        None,
    )
    if not task:
        pytest.skip("No billable task with carrier and calculated price")
    task_id = int(task["ID"])

    r = api.post(f"{BASE_URL}/api/admin/transport/billing/orders", json={
        "company": task["TK_NAME"],
        "date_from": TODAY,
        "date_to": TODAY,
    })
    if r.status_code not in (200, 201):
        pytest.skip(f"Cannot create billing order: {r.status_code}")
    order_id = r.json()["order_id"]

    r_add = api.post(
        f"{BASE_URL}/api/admin/transport/billing/orders/{order_id}/tasks",
        json={"tt_ids": [task_id]},
    )
    if r_add.status_code != 200:
        pytest.skip(f"Cannot link billable task to order: {r_add.status_code} {r_add.text}")
    return {"order_id": order_id, "task_id": task_id}


class TestRecalculatePrice:
    def test_recalculate_returns_200(self, api, task_id):
        r = api.post(f"{BASE_URL}/api/admin/transport/tasks/{task_id}/recalculate-price")
        assert r.status_code == 200, f"{r.status_code}: {r.text}"

    def test_recalculate_returns_price_field(self, api, task_id):
        r = api.post(f"{BASE_URL}/api/admin/transport/tasks/{task_id}/recalculate-price")
        data = r.json()
        assert "price" in data
        assert isinstance(data["price"], (int, float))
        assert data["price"] >= 0

    def test_recalculate_returns_task_id(self, api, task_id):
        r = api.post(f"{BASE_URL}/api/admin/transport/tasks/{task_id}/recalculate-price")
        data = r.json()
        assert data.get("task_id") == task_id

    def test_recalculate_nonexistent_404(self, api):
        r = api.post(f"{BASE_URL}/api/admin/transport/tasks/999999999/recalculate-price")
        assert r.status_code == 404


class TestSetPrice:
    def test_set_price_200(self, api, task_id):
        r = api.patch(
            f"{BASE_URL}/api/admin/transport/tasks/{task_id}/price",
            json={"price": 12345.50},
        )
        assert r.status_code == 200, f"{r.status_code}: {r.text}"

    def test_set_price_returns_price(self, api, task_id):
        r = api.patch(
            f"{BASE_URL}/api/admin/transport/tasks/{task_id}/price",
            json={"price": 9999.00},
        )
        data = r.json()
        assert data.get("price") == 9999.00

    def test_set_price_nonexistent_404(self, api):
        r = api.patch(
            f"{BASE_URL}/api/admin/transport/tasks/999999999/price",
            json={"price": 100.0},
        )
        assert r.status_code == 404

    def test_set_price_negative_rejected(self, api, task_id):
        r = api.patch(
            f"{BASE_URL}/api/admin/transport/tasks/{task_id}/price",
            json={"price": -100.0},
        )
        assert r.status_code == 422


class TestRemoveTaskFromBillingOrder:
    def test_remove_task_200(self, api, billing_order_with_task):
        order_id = billing_order_with_task["order_id"]
        task_id = billing_order_with_task["task_id"]
        r = api.delete(
            f"{BASE_URL}/api/admin/transport/billing/orders/{order_id}/tasks/{task_id}"
        )
        assert r.status_code == 200, f"{r.status_code}: {r.text}"

    def test_remove_task_returns_removed_flag(self, api, billing_order_with_task):
        order_id = billing_order_with_task["order_id"]
        task_id = billing_order_with_task["task_id"]
        # Re-add the task first
        api.post(
            f"{BASE_URL}/api/admin/transport/billing/orders/{order_id}/tasks",
            json={"tt_ids": [task_id]},
        )
        r = api.delete(
            f"{BASE_URL}/api/admin/transport/billing/orders/{order_id}/tasks/{task_id}"
        )
        if r.status_code == 200:
            assert r.json().get("removed") is True

    def test_remove_nonexistent_order_404(self, api):
        r = api.delete(
            f"{BASE_URL}/api/admin/transport/billing/orders/999999999/tasks/1"
        )
        assert r.status_code == 404
