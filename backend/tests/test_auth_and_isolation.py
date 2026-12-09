"""Tests for Firebase token authentication, store onboarding, migration safety, and strict tenant isolation."""

from datetime import date, timedelta
from pathlib import Path

from fastapi.testclient import TestClient

from app.database import get_connection, init_db


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_unauthenticated_and_invalid_token_rejected(unauth_client: TestClient):
    # Public /health remains accessible
    health = unauth_client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    # Missing token rejected on auth and store endpoints
    assert unauth_client.get("/api/auth/me").status_code == 401
    assert unauth_client.get("/api/products").status_code == 401
    assert unauth_client.get("/api/inventory/batches").status_code == 401
    assert unauth_client.get("/api/alerts").status_code == 401
    assert unauth_client.get("/api/reports/overview").status_code == 401

    # Invalid token rejected
    assert unauth_client.get("/api/auth/me", headers=_auth("forged-invalid-token")).status_code == 401
    assert unauth_client.post("/api/auth/google", headers=_auth("bad-token")).status_code == 401


def test_google_login_store_registration_and_duplicate_prevention(unauth_client: TestClient):
    # 1. First-time Google login creates user without store
    res = unauth_client.post("/api/auth/google", headers=_auth("test-token-google-new"))
    assert res.status_code == 200
    payload = res.json()
    assert payload["user"]["email"] == "newshop@gmail.com"
    assert payload["user"]["firebase_uid"] == "uid-google-new"
    assert payload["needs_store_setup"] is True
    assert payload["store"] is None

    # Protected store endpoints require completing store onboarding first
    assert unauth_client.get("/api/products", headers=_auth("test-token-google-new")).status_code == 403

    # 2. Complete store registration
    reg = unauth_client.post(
        "/api/auth/register",
        headers=_auth("test-token-google-new"),
        json={
            "full_name": "Ramesh Kumar",
            "store_name": "Sunrise Fresh Mart",
            "address": "MG Road, Vijayawada",
            "contact_number": "+91-9848000111",
        },
    )
    assert reg.status_code == 200
    reg_body = reg.json()
    assert reg_body["needs_store_setup"] is False
    assert reg_body["store"]["store_name"] == "Sunrise Fresh Mart"
    assert reg_body["user"]["full_name"] == "Ramesh Kumar"
    store_id = reg_body["store"]["id"]

    # 3. Duplicate store creation for the same user is rejected
    dup = unauth_client.post(
        "/api/auth/register",
        headers=_auth("test-token-google-new"),
        json={"store_name": "Another Duplicate Store"},
    )
    assert dup.status_code == 409

    # 4. Returning user login loads the exact same user & existing store
    returning = unauth_client.post("/api/auth/google", headers=_auth("test-token-google-new"))
    assert returning.status_code == 200
    assert returning.json()["needs_store_setup"] is False
    assert returning.json()["store"]["id"] == store_id

    # 5. Get & update authenticated store profile
    store_res = unauth_client.get("/api/auth/store", headers=_auth("test-token-google-new"))
    assert store_res.status_code == 200
    assert store_res.json()["store_name"] == "Sunrise Fresh Mart"

    upd_res = unauth_client.put(
        "/api/auth/store",
        headers=_auth("test-token-google-new"),
        json={"store_name": "Sunrise Superstore", "contact_number": "9999988888"},
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["store_name"] == "Sunrise Superstore"

    # 6. Logout succeeds
    logout_res = unauth_client.post("/api/auth/logout", headers=_auth("test-token-google-new"))
    assert logout_res.status_code == 200
    assert logout_res.json()["logged_out"] is True


def test_strict_multi_store_tenant_isolation(unauth_client: TestClient):
    # Register Store A and Store B
    reg_a = unauth_client.post(
        "/api/auth/register",
        headers=_auth("test-token-user-a"),
        json={"full_name": "Alice", "store_name": "ABC Supermarket"},
    )
    assert reg_a.status_code == 200
    store_a_id = reg_a.json()["store"]["id"]

    reg_b = unauth_client.post(
        "/api/auth/register",
        headers=_auth("test-token-user-b"),
        json={"full_name": "Bob", "store_name": "XYZ Grocery Store"},
    )
    assert reg_b.status_code == 200
    store_b_id = reg_b.json()["store"]["id"]
    assert store_a_id != store_b_id

    # Fresh stores do NOT see seeded Demo Store 1 data
    assert unauth_client.get("/api/products", headers=_auth("test-token-user-a")).json() == []
    assert unauth_client.get("/api/inventory/batches", headers=_auth("test-token-user-b")).json() == []
    assert unauth_client.get("/api/alerts", headers=_auth("test-token-user-a")).json() == []
    assert unauth_client.get("/api/market-basket/transactions", headers=_auth("test-token-user-b")).json() == []

    # Store A creates a product (also attempt store_id spoofing to Store B — must be ignored)
    prod_a_res = unauth_client.post(
        f"/api/products?store_id={store_b_id}",
        headers=_auth("test-token-user-a"),
        json={
            "store_id": store_b_id,
            "sku": "STOREA-MILK-01",
            "name": "Store A Whole Milk",
            "category": "Dairy",
            "unit": "L",
            "cost_price": 45.0,
            "unit_price": 60.0,
            "reorder_level": 10,
            "default_shelf_life_days": 5,
        },
    )
    assert prod_a_res.status_code == 201
    prod_a = prod_a_res.json()

    # Store B can create a product with the exact same SKU in its own store namespace
    prod_b_res = unauth_client.post(
        "/api/products",
        headers=_auth("test-token-user-b"),
        json={
            "sku": "STOREA-MILK-01",
            "name": "Store B Paneer",
            "category": "Dairy",
            "unit": "pack",
            "cost_price": 70.0,
            "unit_price": 95.0,
            "reorder_level": 5,
            "default_shelf_life_days": 7,
        },
    )
    assert prod_b_res.status_code == 201
    prod_b = prod_b_res.json()

    # Store A only sees Store A's product; Store B only sees Store B's product
    list_a = unauth_client.get("/api/products", headers=_auth("test-token-user-a")).json()
    list_b = unauth_client.get("/api/products", headers=_auth("test-token-user-b")).json()
    assert [p["id"] for p in list_a] == [prod_a["id"]]
    assert [p["id"] for p in list_b] == [prod_b["id"]]

    # Store B cannot view, edit, or delete Store A's product via ID (IDOR protection)
    assert unauth_client.get(f"/api/products/{prod_a['id']}", headers=_auth("test-token-user-b")).status_code == 404
    assert (
        unauth_client.put(
            f"/api/products/{prod_a['id']}",
            headers=_auth("test-token-user-b"),
            json={"name": "Hijacked"},
        ).status_code
        == 404
    )
    assert unauth_client.delete(f"/api/products/{prod_a['id']}", headers=_auth("test-token-user-b")).status_code == 404

    # Store A adds an expiring-soon batch
    today_str = date.today().isoformat()
    exp_soon = (date.today() + timedelta(days=2)).isoformat()
    batch_a_res = unauth_client.post(
        "/api/inventory/batches",
        headers=_auth("test-token-user-a"),
        json={
            "product_id": prod_a["id"],
            "batch_code": "A-BATCH-01",
            "quantity": 12,
            "arrival_date": today_str,
            "expiry_date": exp_soon,
        },
    )
    assert batch_a_res.status_code == 201
    batch_a = batch_a_res.json()

    # Store B cannot create a batch under Store A's product_id
    bad_batch = unauth_client.post(
        "/api/inventory/batches",
        headers=_auth("test-token-user-b"),
        json={
            "product_id": prod_a["id"],
            "batch_code": "HACK-BATCH",
            "quantity": 5,
            "arrival_date": today_str,
            "expiry_date": exp_soon,
        },
    )
    assert bad_batch.status_code == 404

    # Store B cannot view via filter, update, adjust, or delete Store A's batch
    assert (
        unauth_client.get(
            f"/api/inventory/batches?product_id={prod_a['id']}",
            headers=_auth("test-token-user-b"),
        ).json()
        == []
    )
    assert (
        unauth_client.put(
            f"/api/inventory/batches/{batch_a['id']}",
            headers=_auth("test-token-user-b"),
            json={"quantity": 1},
        ).status_code
        == 404
    )
    assert (
        unauth_client.patch(
            f"/api/inventory/batches/{batch_a['id']}/adjust",
            headers=_auth("test-token-user-b"),
            json={"delta": -1},
        ).status_code
        == 404
    )
    assert (
        unauth_client.delete(
            f"/api/inventory/batches/{batch_a['id']}",
            headers=_auth("test-token-user-b"),
        ).status_code
        == 404
    )

    # Store A checks expiry summary, syncs alerts, recommendations, transactions, recipes, reports
    summary_a = unauth_client.get("/api/expiry/summary", headers=_auth("test-token-user-a")).json()
    summary_b = unauth_client.get("/api/expiry/summary", headers=_auth("test-token-user-b")).json()
    assert summary_a["summary"]["near_expiry_batch_count"] == 1
    assert summary_b["summary"]["near_expiry_batch_count"] == 0

    sync_a = unauth_client.post("/api/alerts/sync", headers=_auth("test-token-user-a"))
    assert sync_a.status_code == 200

    alerts_a = unauth_client.get("/api/alerts", headers=_auth("test-token-user-a")).json()
    alerts_b = unauth_client.get("/api/alerts", headers=_auth("test-token-user-b")).json()
    assert len(alerts_a) >= 1
    assert alerts_b == []

    # Store B cannot acknowledge Store A's alert
    assert (
        unauth_client.patch(
            f"/api/alerts/{alerts_a[0]['id']}",
            headers=_auth("test-token-user-b"),
            json={"status": "acknowledged"},
        ).status_code
        == 404
    )

    # Store A records a transaction; Store B must not see it
    tx_res = unauth_client.post(
        "/api/market-basket/transactions",
        headers=_auth("test-token-user-a"),
        json={"product_ids": [prod_a["id"]]},
    )
    assert tx_res.status_code == 201
    assert len(unauth_client.get("/api/market-basket/transactions", headers=_auth("test-token-user-a")).json()) == 1
    assert unauth_client.get("/api/market-basket/transactions", headers=_auth("test-token-user-b")).json() == []

    # Recommendations are scoped strictly per store
    recs_a = unauth_client.get("/api/recommendations", headers=_auth("test-token-user-a")).json()
    recs_b = unauth_client.get("/api/recommendations", headers=_auth("test-token-user-b")).json()
    assert "Store A Whole Milk" in str(recs_a)
    assert "Store A Whole Milk" not in str(recs_b)

    # Reports and CSV exports are strictly isolated
    rep_a = unauth_client.get("/api/reports/overview", headers=_auth("test-token-user-a")).json()
    rep_b = unauth_client.get("/api/reports/overview", headers=_auth("test-token-user-b")).json()
    assert rep_a["kpis"]["total_products"] == 1
    assert rep_b["kpis"]["total_products"] == 1
    assert rep_a["kpis"]["total_units_in_stock"] == 12
    assert rep_b["kpis"]["total_units_in_stock"] == 0
    assert rep_a["kpis"]["near_expiry_batches"] == 1
    assert rep_b["kpis"]["near_expiry_batches"] == 0

    csv_a = unauth_client.get("/api/reports/export/inventory.csv", headers=_auth("test-token-user-a"))
    csv_b = unauth_client.get("/api/reports/export/inventory.csv", headers=_auth("test-token-user-b"))
    assert csv_a.status_code == 200 and "Store A Whole Milk" in csv_a.text and "Store B Paneer" not in csv_a.text
    assert csv_b.status_code == 200 and "Store B Paneer" in csv_b.text and "Store A Whole Milk" not in csv_b.text

    # Store B creates a custom recipe; Store A cannot see or delete it
    rec_b = unauth_client.post(
        "/api/recipes",
        headers=_auth("test-token-user-b"),
        json={
            "name": "Store B Paneer Tikka",
            "cuisine": "Indian",
            "prep_time_minutes": 20,
            "description": "Custom Store B recipe",
            "ingredients": [
                {"product_id": prod_b["id"], "quantity_required": 1, "unit": "pack"}
            ],
        },
    )
    assert rec_b.status_code == 201
    rec_b_id = rec_b.json()["id"]
    assert unauth_client.get("/api/recipes", headers=_auth("test-token-user-a")).json() == []
    assert unauth_client.delete(f"/api/recipes/{rec_b_id}", headers=_auth("test-token-user-a")).status_code == 404


def test_database_migration_preserves_existing_data_idempotently(test_db_path: Path):
    with get_connection(test_db_path) as conn:
        before_products = conn.execute("SELECT COUNT(*) FROM products").fetchone()[0]
        before_batches = conn.execute("SELECT COUNT(*) FROM batches").fetchone()[0]
        before_stores = conn.execute("SELECT COUNT(*) FROM stores").fetchone()[0]
        assert before_products > 0
        assert before_batches > 0
        assert before_stores == 1

    # Re-running init_db must be safe and preserve all existing data under Store 1
    init_db(db_path=test_db_path, seed=False)

    with get_connection(test_db_path) as conn:
        after_products = conn.execute("SELECT COUNT(*) FROM products WHERE store_id = 1").fetchone()[0]
        after_batches = conn.execute("SELECT COUNT(*) FROM batches WHERE store_id = 1").fetchone()[0]
        after_stores = conn.execute("SELECT COUNT(*) FROM stores").fetchone()[0]
        fk_violations = conn.execute("PRAGMA foreign_key_check").fetchall()
        assert after_products == before_products
        assert after_batches == before_batches
        assert after_stores == 1
        assert fk_violations == []
