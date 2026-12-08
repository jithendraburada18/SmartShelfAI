"""Tests for Module 3 (Market Basket), Module 4 (Recipes), and Module 5 (Expiry)."""

from datetime import timedelta
from fastapi.testclient import TestClient

from app.config import ist_today


def test_market_basket_fpgrowth_and_apriori(client: TestClient) -> None:
    fp_res = client.get("/api/market-basket/rules?algorithm=fpgrowth&min_support=0.15&min_confidence=0.5")
    assert fp_res.status_code == 200
    fp_data = fp_res.json()
    assert fp_data["algorithm"] == "fpgrowth"
    assert len(fp_data["rules"]) > 0
    all_rule_items = {
        item
        for r in fp_data["rules"]
        for item in (r["antecedents"] + r["consequents"])
    }
    assert "Toor Dal" in all_rule_items or "Amul Milk" in all_rule_items

    ap_res = client.get("/api/market-basket/rules?algorithm=apriori&min_support=0.15&min_confidence=0.5")
    assert ap_res.status_code == 200
    assert ap_res.json()["algorithm"] == "apriori"
    assert len(ap_res.json()["rules"]) > 0

    # Record a new transaction
    products = client.get("/api/products").json()
    tx_res = client.post(
        "/api/market-basket/transactions",
        json={"product_ids": [products[0]["id"], products[1]["id"]]},
    )
    assert tx_res.status_code == 201
    assert tx_res.json()["transaction_code"].startswith("TX-")


def test_recipes_and_pairings(client: TestClient) -> None:
    recipes = client.get("/api/recipes").json()
    assert len(recipes) >= 6

    products = client.get("/api/products").json()
    toor_dal = next(p for p in products if p["name"] == "Toor Dal")
    new_recipe = {
        "name": "Vijayawada Pesarattu Upma",
        "cuisine": "Andhra",
        "prep_time_minutes": 20,
        "description": "Crispy green gram dosa served with ginger chutney",
        "instructions": "Prepare batter and roast on hot tawa.",
        "ingredients": [
            {"product_id": products[0]["id"], "quantity_required": 1, "unit": "kg", "is_optional": False},
            {"product_id": toor_dal["id"], "quantity_required": 1, "unit": "kg", "is_optional": False},
        ],
    }
    created = client.post("/api/recipes", json=new_recipe)
    assert created.status_code == 201
    assert created.json()["name"] == "Vijayawada Pesarattu Upma"

    pair_res = client.get(f"/api/recipes/pairings/{toor_dal['id']}")
    assert pair_res.status_code == 200
    assert len(pair_res.json()["paired_products"]) > 0

    # Admin recipe update (with approved alternative) & delete
    alt_prod = products[1]
    upd_res = client.put(
        f"/api/recipes/{created.json()['id']}",
        json={
            "prep_time_minutes": 25,
            "ingredients": [
                {
                    "product_id": products[0]["id"],
                    "quantity_required": 1,
                    "unit": "kg",
                    "is_optional": False,
                    "alternative_product_ids": [alt_prod["id"]],
                },
                {
                    "product_id": toor_dal["id"],
                    "quantity_required": 0.5,
                    "unit": "kg",
                    "is_optional": False,
                    "alternative_product_ids": [],
                },
            ],
        },
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["prep_time_minutes"] == 25
    assert alt_prod["id"] in upd_res.json()["ingredients"][0]["alternative_product_ids"]

    del_res = client.delete(f"/api/recipes/{created.json()['id']}")
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True


def test_expiry_recipe_combo_optimization_and_approval_workflow(client: TestClient) -> None:
    today = ist_today()

    # Create a controlled recipe (Cake) with 1 expiring ingredient + 2 healthy companions + 1 expired exclusion check
    p_milk = client.post(
        "/api/products",
        json={
            "sku": "SKU-CK-MLK",
            "name": "Cake Fresh Milk",
            "category": "Dairy Products",
            "unit": "L",
            "unit_price": 70.0,
            "cost_price": 42.0,
        },
    ).json()
    p_sugar = client.post(
        "/api/products",
        json={
            "sku": "SKU-CK-SUG",
            "name": "Cake Fine Sugar",
            "category": "Cooking Essentials",
            "unit": "kg",
            "unit_price": 60.0,
            "cost_price": 36.0,
        },
    ).json()
    p_flour = client.post(
        "/api/products",
        json={
            "sku": "SKU-CK-FLR",
            "name": "Cake Flour",
            "category": "Rice and Grains",
            "unit": "kg",
            "unit_price": 80.0,
            "cost_price": 45.0,
        },
    ).json()

    # Add an expired milk batch (must never be recommended) AND a near-expiry milk batch (+1 day)
    client.post(
        "/api/inventory/batches",
        json={
            "product_id": p_milk["id"],
            "batch_code": "B-CK-EXP",
            "quantity": 10,
            "arrival_date": (today - timedelta(days=5)).isoformat(),
            "expiry_date": (today - timedelta(days=1)).isoformat(),
        },
    )
    valid_milk_batch = client.post(
        "/api/inventory/batches",
        json={
            "product_id": p_milk["id"],
            "batch_code": "B-CK-NEAR",
            "quantity": 12,
            "arrival_date": (today - timedelta(days=2)).isoformat(),
            "expiry_date": (today + timedelta(days=1)).isoformat(),
        },
    ).json()

    for prod, code in ((p_sugar, "B-CK-SUG"), (p_flour, "B-CK-FLR")):
        client.post(
            "/api/inventory/batches",
            json={
                "product_id": prod["id"],
                "batch_code": code,
                "quantity": 25,
                "arrival_date": (today - timedelta(days=5)).isoformat(),
                "expiry_date": (today + timedelta(days=60)).isoformat(),
            },
        )

    rec = client.post(
        "/api/recipes",
        json={
            "name": "Bakery Sponge Cake",
            "cuisine": "Bakery",
            "prep_time_minutes": 40,
            "description": "Soft home-baked sponge cake",
            "ingredients": [
                {"product_id": p_milk["id"], "quantity_required": 1, "unit": "L", "is_optional": False},
                {"product_id": p_sugar["id"], "quantity_required": 1, "unit": "kg", "is_optional": False},
                {"product_id": p_flour["id"], "quantity_required": 1, "unit": "kg", "is_optional": False},
            ],
        },
    )
    assert rec.status_code == 201

    gen_res = client.post("/api/recipes/combos/generate", json={"window_days": 3})
    assert gen_res.status_code == 200
    data = gen_res.json()
    assert data["summary"]["expiry_risk_products"] >= 1
    assert data["summary"]["potential_recipe_combos"] >= 1
    assert data["summary"]["recommended_combos"] >= 1

    cake_combos = [c for c in data["combos"] if c["recipe_id"] == rec.json()["id"]]
    assert len(cake_combos) >= 1
    top_cake = cake_combos[0]

    # Must use non-expired batch B-CK-NEAR, never B-CK-EXP
    used_batch_codes = {item["batch_code"] for item in top_cake["items"]}
    assert "B-CK-EXP" not in used_batch_codes
    assert valid_milk_batch["batch_code"] in used_batch_codes

    # Verify Profit & Loss optimization invariants
    assert top_cake["total_cost"] > 0
    assert top_cake["normal_selling_price"] > top_cake["suggested_combo_price"] > top_cake["total_cost"]
    assert top_cake["discount_pct"] > 0
    assert top_cake["expected_profit"] > 0
    assert top_cake["expected_expiry_loss_avoided"] > 0
    assert top_cake["expected_financial_benefit"] > 0
    assert "Cake Fresh Milk" in top_cake["recommendation_reason"]

    cid = top_cake["id"]
    # Cannot activate directly before owner approval
    premature_act = client.patch(f"/api/recipes/combos/{cid}", json={"status": "active"})
    assert premature_act.status_code == 400

    # Edit custom combo price (must stay above cost)
    bad_price = client.patch(
        f"/api/recipes/combos/{cid}",
        json={"custom_combo_price": top_cake["total_cost"] - 1},
    )
    assert bad_price.status_code == 422

    # Approve -> Activate workflow
    approved = client.patch(
        f"/api/recipes/combos/{cid}",
        json={"status": "approved", "notes": "Front dairy display"},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"

    activated = client.patch(f"/api/recipes/combos/{cid}", json={"status": "active"})
    assert activated.status_code == 200
    assert activated.json()["status"] == "active"


def test_expiry_and_wastage_estimation(client: TestClient) -> None:
    # Add an already-expired batch to verify expired tracking
    products = client.get("/api/products").json()
    pid = products[0]["id"]
    today = ist_today()
    client.post(
        "/api/inventory/batches",
        json={
            "product_id": pid,
            "batch_code": "B-EXPIRED-99",
            "quantity": 4,
            "arrival_date": (today - timedelta(days=10)).isoformat(),
            "expiry_date": (today - timedelta(days=2)).isoformat(),
        },
    )

    res = client.get("/api/expiry/summary?warning_days=3")
    assert res.status_code == 200
    data = res.json()
    assert data["currency"] == "INR"
    assert data["timezone"] == "Asia/Kolkata"
    assert data["summary"]["expired_batch_count"] >= 1
    assert data["summary"]["near_expiry_batch_count"] >= 1
    assert data["summary"]["projected_wastage_cost"] > 0
    assert data["expired_batches"][0]["expiry_label"] == "Expired"
    assert any(
        b["expiry_label"] in ("Expiring Today", "Expires Tomorrow")
        for b in data["near_expiry_batches"]
    )
