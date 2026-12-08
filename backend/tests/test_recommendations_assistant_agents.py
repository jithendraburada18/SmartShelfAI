"""Tests for Module 6 (Recommendations), Module 7 (Groq Assistant), and Module 8 (Agents)."""

from unittest.mock import AsyncMock, patch
from fastapi.testclient import TestClient

from app.config import get_settings


def test_combined_recommendations(client: TestClient) -> None:
    products = client.get("/api/products").json()
    pid = products[0]["id"]

    res = client.get(f"/api/recommendations?product_id={pid}&query=idli+sambar+breakfast&limit=5")
    assert res.status_code == 200
    data = res.json()
    assert len(data["recommendations"]) > 0
    assert "semantic_backend" in data
    assert isinstance(data["rescue_bundles"], list)
    assert len(data["illustrative_tips"]) > 0


def test_assistant_fallback_without_key(client: TestClient) -> None:
    res = client.post(
        "/api/assistant/chat",
        json={"message": "What items are expiring soon?", "include_live_context": True},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["used_fallback"] is True
    assert data["provider"] == "local-fallback"
    assert "SmartShelf AI Assistant" in data["reply"]
    assert "₹" in data["reply"]
    assert "$" not in data["reply"]


def test_assistant_with_mocked_groq(client: TestClient, monkeypatch) -> None:
    monkeypatch.setenv("GROQ_API_KEY", "gsk_test_mock_key")
    get_settings.cache_clear()

    class MockResp:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict:
            return {"choices": [{"message": {"content": "Promote Vijayawada Idli & Sambar Combo today."}}]}

    with patch("app.services.groq_service.httpx.AsyncClient.post", new=AsyncMock(return_value=MockResp())):
        res = client.post(
            "/api/assistant/chat",
            json={"message": "How should I reduce tomato wastage?", "include_live_context": True},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["used_fallback"] is False
        assert data["provider"] == "groq"
        assert "Idli & Sambar" in data["reply"]


def test_agentic_workflows(client: TestClient) -> None:
    for wf in ("expiry_rescue", "restock_planner", "wastage_mitigation"):
        res = client.post(
            "/api/agents/run",
            json={"workflow": wf, "threshold_days": 3, "auto_create_alerts": True},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["workflow_name"] == wf
        assert data["status"] == "completed"
        assert len(data["steps"]) >= 2

    runs = client.get("/api/agents/runs").json()
    assert len(runs) == 3
