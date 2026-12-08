"""Tests for Health, Module 1 (Products), and Module 2 (Inventory & Batches)."""

from datetime import timedelta
from fastapi.testclient import TestClient

from app.config import ist_today


def test_health_endpoint(client: TestClient) -> None:
    res = client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["database"] == "sqlite3"
    assert data["currency"] == "INR"
    assert data["timezone"] == "Asia/Kolkata"
    assert "Vijayawada" in data["region"]
    assert data["product_count"] >= 50


def test_product_crud_and_duplicate_sku(client: TestClient) -> None:
    payload = {
        "sku": "SKU-TEST-VJA01",
        "name": "Pesarattu Batter",
        "category": "Regional Products",
        "unit": "Packet",
        "unit_price": 72.00,
        "cost_price": 48.00,
        "reorder_level": 10,
        "default_shelf_life_days": 3,
        "description": "Fresh Vijayawada green moong pesarattu batter",
    }
    create_res = client.post("/api/products", json=payload)
    assert create_res.status_code == 201
    created = create_res.json()
    pid = created["id"]
    assert created["sku"] == "SKU-TEST-VJA01"

    dup_res = client.post("/api/products", json=payload)
    assert dup_res.status_code == 409

    upd_res = client.put(f"/api/products/{pid}", json={"unit_price": 75.00})
    assert upd_res.status_code == 200
    assert upd_res.json()["unit_price"] == 75.00

    del_res = client.delete(f"/api/products/{pid}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True

    get_res = client.get(f"/api/products/{pid}")
    assert get_res.status_code == 404


def test_batch_creation_adjustment_and_validation(client: TestClient) -> None:
    products = client.get("/api/products").json()
    pid = products[0]["id"]
    today = ist_today()

    # Invalid dates: expiry before arrival
    bad_batch = {
        "product_id": pid,
        "batch_code": "B-BAD-01",
        "quantity": 10,
        "arrival_date": today.isoformat(),
        "expiry_date": (today - timedelta(days=1)).isoformat(),
    }
    assert client.post("/api/inventory/batches", json=bad_batch).status_code == 422

    # Valid batch
    good_batch = {
        "product_id": pid,
        "batch_code": "B-TEST-100",
        "quantity": 15,
        "arrival_date": today.isoformat(),
        "expiry_date": (today + timedelta(days=5)).isoformat(),
        "supplier": "Krishna District Vegetable Suppliers",
    }
    res = client.post("/api/inventory/batches", json=good_batch)
    assert res.status_code == 201
    batch_id = res.json()["id"]

    # Adjust stock down
    adj = client.patch(
        f"/api/inventory/batches/{batch_id}/adjust",
        json={"delta": -5, "reason": "sale"},
    )
    assert adj.status_code == 200
    assert adj.json()["quantity"] == 10

    # Over-deduction should fail with 400
    over = client.patch(
        f"/api/inventory/batches/{batch_id}/adjust",
        json={"delta": -50, "reason": "sale"},
    )
    assert over.status_code == 400

    # Deplete batch completely -> preserved in DB, hidden from active batch list
    deplete = client.patch(
        f"/api/inventory/batches/{batch_id}/adjust",
        json={"delta": -10, "reason": "sold_out"},
    )
    assert deplete.status_code == 200
    assert deplete.json()["quantity"] == 0
    active_codes = [b["batch_code"] for b in client.get("/api/inventory/batches").json()]
    assert "B-TEST-100" not in active_codes


def test_intelligent_inventory_sorting_and_recommendations(client: TestClient) -> None:
    today = ist_today()

    # Create 3 products expiring on the exact same day (+2 days) with different margins
    p_low = client.post(
        "/api/products",
        json={
            "sku": "SKU-SORT-LOW",
            "name": "Low Margin Item",
            "category": "Dairy Products",
            "unit": "Packet",
            "unit_price": 100.0,
            "cost_price": 90.0,  # 10% margin
        },
    ).json()
    p_high = client.post(
        "/api/products",
        json={
            "sku": "SKU-SORT-HIGH",
            "name": "High Margin Item",
            "category": "Dairy Products",
            "unit": "Packet",
            "unit_price": 100.0,
            "cost_price": 50.0,  # 50% margin
        },
    ).json()
    p_nomargin = client.post(
        "/api/products",
        json={
            "sku": "SKU-SORT-NA",
            "name": "No Cost Item",
            "category": "Dairy Products",
            "unit": "Packet",
            "unit_price": 100.0,
            "cost_price": 0.0,  # margin unavailable
        },
    ).json()

    # Also create an expired batch and a +1 day low-margin batch
    p_urgent = client.post(
        "/api/products",
        json={
            "sku": "SKU-SORT-URG",
            "name": "Tomorrow Low Margin",
            "category": "Dairy Products",
            "unit": "Packet",
            "unit_price": 100.0,
            "cost_price": 95.0,  # 5% margin
        },
    ).json()

    for prod, code, exp_offset in (
        (p_low, "B-SORT-LOW", 2),
        (p_nomargin, "B-SORT-NA", 2),
        (p_high, "B-SORT-HIGH", 2),
        (p_urgent, "B-SORT-URG", 1),
        (p_low, "B-SORT-EXP", -1),
    ):
        res = client.post(
            "/api/inventory/batches",
            json={
                "product_id": prod["id"],
                "batch_code": code,
                "quantity": 5,
                "arrival_date": (today - timedelta(days=3)).isoformat(),
                "expiry_date": (today + timedelta(days=exp_offset)).isoformat(),
            },
        )
        assert res.status_code == 201

    batches = client.get("/api/inventory/batches").json()
    codes = [b["batch_code"] for b in batches]

    # Expiry urgency must override profit margin:
    # Expired (-1) < Tomorrow (+1, 5% margin) < +2 days High (50%) < +2 days Low (10%) < +2 days Unavailable
    idx_exp = codes.index("B-SORT-EXP")
    idx_urg = codes.index("B-SORT-URG")
    idx_high = codes.index("B-SORT-HIGH")
    idx_low = codes.index("B-SORT-LOW")
    idx_na = codes.index("B-SORT-NA")
    assert idx_exp < idx_urg < idx_high < idx_low < idx_na

    by_code = {b["batch_code"]: b for b in batches}
    assert by_code["B-SORT-EXP"]["priority_status"] == "Expired"
    assert by_code["B-SORT-URG"]["priority_status"] == "Expires Tomorrow"
    assert by_code["B-SORT-HIGH"]["priority_status"] == "Critical (2–3 days)"
    assert by_code["B-SORT-HIGH"]["gross_profit_margin_pct"] == 50.0
    assert by_code["B-SORT-NA"]["margin_available"] is False

    recs = client.get("/api/inventory/recommendations").json()
    assert len(recs) > 0
    assert any(r["type"] == "expired_disposal" and "disposal" in r["message"].lower() for r in recs)


def test_batch_update_metadata_and_delete(client: TestClient) -> None:
    products = client.get("/api/products").json()
    pid = products[0]["id"]
    today = ist_today()

    created = client.post(
        "/api/inventory/batches",
        json={
            "product_id": pid,
            "batch_code": "B-EDIT-001",
            "manufacturer_batch_number": "MFG-AP-991",
            "quantity": 20,
            "manufacturing_date": (today - timedelta(days=5)).isoformat(),
            "arrival_date": (today - timedelta(days=1)).isoformat(),
            "expiry_date": (today + timedelta(days=10)).isoformat(),
            "supplier": "Local Dairy Distributor",
            "cost_per_unit": 45.5,
            "notes": "Initial bay A1",
        },
    )
    assert created.status_code == 201
    batch = created.json()
    assert batch["manufacturer_batch_number"] == "MFG-AP-991"
    assert batch["manufacturing_date"] == (today - timedelta(days=5)).isoformat()

    updated = client.put(
        f"/api/inventory/batches/{batch['id']}",
        json={
            "manufacturer_batch_number": "MFG-AP-992",
            "quantity": 18,
            "cost_per_unit": 47.0,
            "notes": "Moved to front chiller",
        },
    )
    assert updated.status_code == 200
    u_data = updated.json()
    assert u_data["manufacturer_batch_number"] == "MFG-AP-992"
    assert u_data["quantity"] == 18
    assert u_data["cost_per_unit"] == 47.0
    assert u_data["notes"] == "Moved to front chiller"

    deleted = client.delete(f"/api/inventory/batches/{batch['id']}")
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True

    active_codes = [b["batch_code"] for b in client.get("/api/inventory/batches").json()]
    assert "B-EDIT-001" not in active_codes
