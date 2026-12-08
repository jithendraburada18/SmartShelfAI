"""Tests for Module 9 (Alerts), Module 10 (Reports), and Validation."""

from fastapi.testclient import TestClient


def test_alerts_sync_and_lifecycle(client: TestClient) -> None:
    sync_res = client.post("/api/alerts/sync?warning_days=3")
    assert sync_res.status_code == 200
    sync_data = sync_res.json()
    assert sync_data["created_count"] > 0
    alerts = sync_data["alerts"]
    assert len(alerts) > 0

    aid = alerts[0]["id"]
    ack = client.patch(f"/api/alerts/{aid}", json={"status": "acknowledged"})
    assert ack.status_code == 200
    assert ack.json()["status"] == "acknowledged"

    res = client.patch(f"/api/alerts/{aid}", json={"status": "resolved"})
    assert res.status_code == 200
    assert res.json()["status"] == "resolved"
    assert res.json()["resolved_at"] is not None


def test_reports_overview_and_csv_export(client: TestClient) -> None:
    overview = client.get("/api/reports/overview")
    assert overview.status_code == 200
    data = overview.json()
    assert data["kpis"]["total_products"] >= 50
    assert len(data["category_breakdown"]) >= 8

    csv_res = client.get("/api/reports/export/inventory.csv")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "SKU,Name,Category,Unit,Selling Price (INR)" in csv_res.text


def test_input_validation_errors(client: TestClient) -> None:
    # Negative price should be rejected with 422
    bad_prod = {
        "sku": "SKU-NEG",
        "name": "Bad Item",
        "category": "Test",
        "unit_price": -5.0,
    }
    assert client.post("/api/products", json=bad_prod).status_code == 422

    # Short assistant message (<2 chars) should be rejected
    assert client.post("/api/assistant/chat", json={"message": "a"}).status_code == 422
