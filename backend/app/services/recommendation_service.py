"""Module 6: Combined AI Recommendation Engine.
Unifies Market Basket rules, Recipe Pairings, Expiry Urgency, and Semantic Similarity.
"""

import sqlite3
from typing import Any, Dict, List, Optional

from app.services.embedding_service import get_semantic_index
from app.services.expiry_service import get_expiry_and_wastage
from app.services.mba_service import run_market_basket_analysis
from app.services.product_service import list_products
from app.services.recipe_service import list_recipes


def generate_recommendations(
    conn: sqlite3.Connection,
    store_id: int,
    product_id: Optional[int] = None,
    query: Optional[str] = None,
    limit: int = 6,
) -> Dict[str, Any]:
    products = list_products(conn, store_id=store_id)
    product_by_id = {p["id"]: p for p in products}
    product_by_name = {p["name"]: p for p in products}

    expiry_report = get_expiry_and_wastage(conn, store_id=store_id, warning_days=3)
    urgent_by_pid: Dict[int, Dict[str, Any]] = {}
    for b in expiry_report["near_expiry_batches"] + expiry_report["expired_batches"]:
        pid = b["product_id"]
        if pid not in urgent_by_pid or b["days_until_expiry"] < urgent_by_pid[pid]["days_until_expiry"]:
            urgent_by_pid[pid] = b

    mba = run_market_basket_analysis(
        conn, store_id=store_id, algorithm="fpgrowth", min_support=0.12, min_confidence=0.45
    )
    recipes = list_recipes(conn, store_id=store_id)

    # Score candidate products
    scores: Dict[int, float] = {p["id"]: 0.0 for p in products}
    reasons: Dict[int, List[str]] = {p["id"]: [] for p in products}

    # 1) Expiry urgency boost (prioritize moving near-expiry stock via FEFO)
    for pid, batch in urgent_by_pid.items():
        if batch["days_until_expiry"] >= 0:
            boost = max(0.2, (4 - batch["days_until_expiry"]) * 0.25)
            scores[pid] = scores.get(pid, 0.0) + boost
            when = batch.get("expiry_label", f"in {batch['days_until_expiry']}d")
            reasons[pid].append(
                f"{batch['product_name']} batch {batch['batch_code']} ({when}). Prioritize selling it (suggest {batch['suggested_discount_pct']}% discount)."
            )

    # Low-stock check for shop-owner clarity
    for p in products:
        if p["total_stock"] <= p["reorder_level"]:
            scores[p["id"]] = scores.get(p["id"], 0.0) + 0.35
            reasons[p["id"]].append(
                f"{p['name']} stock is running low ({p['total_stock']} {p['unit']} left vs reorder level {p['reorder_level']}). Consider restocking."
            )

    # 2) Market Basket association boost
    anchor_name = product_by_id[product_id]["name"] if product_id and product_id in product_by_id else None
    for rule in mba["rules"]:
        if anchor_name and anchor_name in rule["antecedents"]:
            for cons_name in rule["consequents"]:
                if cons_name in product_by_name:
                    pid = product_by_name[cons_name]["id"]
                    scores[pid] += round(rule["confidence"] * 0.6 + min(rule["lift"], 3.0) * 0.15, 3)
                    reasons[pid].append(
                        f"{anchor_name} and {cons_name} are frequently purchased together ({rule['confidence']:.0%} of baskets)."
                    )
        elif not anchor_name:
            for cons_name in rule["consequents"]:
                if cons_name in product_by_name:
                    pid = product_by_name[cons_name]["id"]
                    scores[pid] += round(rule["support"] * 0.5, 3)
                    reasons[pid].append(
                        f"Popular basket item: often bought with {', '.join(rule['antecedents'])}."
                    )

    # 3) Recipe pairing boost
    for rec in recipes:
        ing_ids = [i["product_id"] for i in rec["ingredients"]]
        if product_id and product_id in ing_ids:
            for pid in ing_ids:
                if pid != product_id and pid in scores:
                    scores[pid] += 0.45
                    reasons[pid].append(f"Pairs in recipe '{rec['name']}'")

    # 4) Semantic similarity boost when query is provided
    sem_index = get_semantic_index()
    if query and query.strip():
        docs = [
            {
                "id": p["id"],
                "text": f"{p['name']} {p['category']} {p['description']}",
            }
            for p in products
        ]
        for doc, sim in sem_index.rank_documents(query, docs, top_k=limit):
            pid = doc["id"]
            scores[pid] += round(sim * 1.2, 3)
            reasons[pid].append(f"Semantic match ({sim:.2f}) for '{query.strip()}'")

    # Exclude anchor product itself
    if product_id in scores:
        scores[product_id] = -1.0

    ranked_ids = sorted(scores.keys(), key=lambda pid: scores[pid], reverse=True)
    recommendations = []
    for pid in ranked_ids:
        if scores[pid] <= 0:
            continue
        p = product_by_id[pid]
        recommendations.append(
            {
                "product_id": pid,
                "sku": p["sku"],
                "name": p["name"],
                "category": p["category"],
                "unit_price": p["unit_price"],
                "total_stock": p["total_stock"],
                "score": round(scores[pid], 3),
                "reasons": list(dict.fromkeys(reasons[pid]))[:3],
            }
        )
        if len(recommendations) >= limit:
            break

    # Also surface top recipe bundles involving expiring items
    rescue_bundles = []
    for rec in recipes:
        expiring_ings = [i["product_name"] for i in rec["ingredients"] if i["product_id"] in urgent_by_pid]
        if expiring_ings:
            rescue_bundles.append(
                {
                    "recipe_id": rec["id"],
                    "recipe_name": rec["name"],
                    "cuisine": rec["cuisine"],
                    "bundle_price": rec["bundle_price"],
                    "readiness_pct": rec["readiness_pct"],
                    "uses_near_expiry": expiring_ings,
                }
            )

    illustrative_tips = [
        "Illustrative seasonal tip: Mango demand may increase during the local Vijayawada summer mango season — plan fruit displays ahead.",
        "Illustrative daily tip: Check fresh vegetable inventory (Tomatoes, Curry Leaves, Okra) early morning before placing wholesale mandi orders.",
        "Illustrative merchandising tip: Place Idli/Dosa Batter near Sambar & Chutney ingredients for quick breakfast cross-selling.",
    ]

    return {
        "anchor_product_id": product_id,
        "query": query,
        "semantic_backend": sem_index.backend_name,
        "recommendations": recommendations,
        "rescue_bundles": rescue_bundles,
        "illustrative_tips": illustrative_tips,
    }
