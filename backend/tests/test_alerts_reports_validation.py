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


def test_cors_origin_parsing_and_preflight_headers(client: TestClient) -> None:
    from app.config import (
        PREVIEW_VERCEL_ORIGIN,
        PRODUCTION_VERCEL_ORIGIN,
        parse_cors_origins,
    )

    # Comma-separated, whitespace, quotes, trailing slashes, and wildcard rejection
    parsed = parse_cors_origins(
        ' "https://smart-shelf-ai-ruddy.vercel.app/" , *, http://localhost:5173/ '
    )
    assert "*" not in parsed
    assert PRODUCTION_VERCEL_ORIGIN in parsed
    assert PREVIEW_VERCEL_ORIGIN in parsed
    assert "http://localhost:5173" in parsed

    # JSON-array format
    json_parsed = parse_cors_origins('["https://smart-shelf-ai-ruddy.vercel.app/"]')
    assert PRODUCTION_VERCEL_ORIGIN in json_parsed
    assert PREVIEW_VERCEL_ORIGIN in json_parsed

    # GET /health and OPTIONS preflight for both production and preview Vercel origins
    for origin in (PRODUCTION_VERCEL_ORIGIN, PREVIEW_VERCEL_ORIGIN):
        health_res = client.get("/health", headers={"Origin": origin})
        assert health_res.status_code == 200
        assert health_res.headers.get("access-control-allow-origin") == origin
        assert health_res.headers.get("access-control-allow-credentials") == "true"

        for path, method in (
            ("/api/alerts", "GET"),
            ("/api/products", "POST"),
            ("/api/inventory/batches/1", "PUT"),
            ("/api/recipes/combos/1", "PATCH"),
        ):
            pre = client.options(
                path,
                headers={
                    "Origin": origin,
                    "Access-Control-Request-Method": method,
                    "Access-Control-Request-Headers": "content-type",
                },
            )
            assert pre.status_code == 200
            assert pre.headers.get("access-control-allow-origin") == origin
            assert pre.headers.get("access-control-allow-credentials") == "true"
            assert method in (pre.headers.get("access-control-allow-methods") or "")

    # Untrusted origin must be rejected (no wildcard)
    bad_pre = client.options(
        "/api/alerts",
        headers={
            "Origin": "https://untrusted.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert bad_pre.status_code == 400
    assert "access-control-allow-origin" not in bad_pre.headers
