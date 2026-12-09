"""Module 8: Agentic AI Workflows service (tenant-isolated by store_id)."""

import json
import sqlite3
from typing import Any, Dict, List

from app.services.alert_service import _upsert_active_alert
from app.services.expiry_service import get_expiry_and_wastage
from app.services.product_service import list_products
from app.services.recipe_service import list_recipes


def list_agent_runs(
    conn: sqlite3.Connection,
    store_id: int,
    limit: int = 20,
) -> List[Dict[str, Any]]:
    rows = conn.execute(
        "SELECT * FROM agent_runs WHERE store_id = ? ORDER BY id DESC LIMIT ?",
        (store_id, limit),
    ).fetchall()
    result = []
    for row in rows:
        item = dict(row)
        item["steps"] = json.loads(item.pop("steps_json"))
        result.append(item)
    return result


def run_agentic_workflow(
    conn: sqlite3.Connection,
    store_id: int,
    workflow: str,
    threshold_days: int = 3,
    auto_create_alerts: bool = True,
) -> Dict[str, Any]:
    steps: List[Dict[str, Any]] = []
    actions_taken: List[str] = []

    if workflow == "expiry_rescue":
        goal = f"Identify batches expiring within {threshold_days} days and pair them with recipe bundles & markdowns."
        expiry = get_expiry_and_wastage(conn, store_id=store_id, warning_days=threshold_days)
        near = expiry["near_expiry_batches"]
        steps.append(
            {
                "step": 1,
                "tool": "expiry_scanner",
                "finding": f"Found {len(near)} near-expiry batches and {len(expiry['expired_batches'])} expired batches.",
            }
        )

        recipes = list_recipes(conn, store_id=store_id)
        near_pids = {b["product_id"] for b in near}
        bundles = [
            r["name"]
            for r in recipes
            if any(ing["product_id"] in near_pids for ing in r["ingredients"])
        ]
        steps.append(
            {
                "step": 2,
                "tool": "recipe_matcher",
                "finding": f"Matched {len(bundles)} rescue recipe bundle(s): {', '.join(bundles) or 'None'}.",
            }
        )

        if auto_create_alerts and near:
            for b in near[:5]:
                _upsert_active_alert(
                    conn,
                    store_id=store_id,
                    alert_type="agent_action",
                    severity="warning",
                    title=f"Agent Markdown Proposal: {b['product_name']}",
                    message=(
                        f"Apply {b['suggested_discount_pct']}% discount on batch {b['batch_code']} "
                        f"({b['quantity']} units, {b['days_until_expiry']}d left)."
                    ),
                    product_id=b["product_id"],
                    batch_id=b["id"],
                )
                actions_taken.append(
                    f"Created {b['suggested_discount_pct']}% markdown alert for {b['batch_code']}"
                )
        steps.append(
            {
                "step": 3,
                "tool": "alert_dispatcher",
                "finding": f"Dispatched {len(actions_taken)} actionable markdown/bundle alert(s).",
            }
        )
        summary = (
            f"Expiry Rescue scanned {len(near)} near-expiry batches, matched {len(bundles)} recipe bundles, "
            f"and generated {len(actions_taken)} alerts."
        )

    elif workflow == "restock_planner":
        goal = "Audit stock levels against reorder thresholds and generate prioritized purchase orders."
        products = list_products(conn, store_id=store_id)
        low_items = [p for p in products if p["total_stock"] <= p["reorder_level"]]
        steps.append(
            {
                "step": 1,
                "tool": "stock_auditor",
                "finding": f"Audited {len(products)} SKUs; {len(low_items)} are at or below reorder level.",
            }
        )

        po_lines = []
        for p in low_items:
            target_qty = max(p["reorder_level"] * 2 - p["total_stock"], p["reorder_level"])
            est_cost = round(target_qty * p["cost_price"], 2)
            po_lines.append(
                {
                    "sku": p["sku"],
                    "name": p["name"],
                    "current_stock": p["total_stock"],
                    "order_qty": target_qty,
                    "estimated_cost": est_cost,
                }
            )
            if auto_create_alerts:
                _upsert_active_alert(
                    conn,
                    store_id=store_id,
                    alert_type="agent_action",
                    severity="warning",
                    title=f"Agent Restock Draft: {p['name']}",
                    message=f"Order {target_qty} {p['unit']} (est. ₹{est_cost:,.2f}) to replenish stock.",
                    product_id=p["id"],
                )
                actions_taken.append(f"PO draft: {target_qty}x {p['sku']} (₹{est_cost:,.2f})")

        steps.append(
            {
                "step": 2,
                "tool": "po_calculator",
                "finding": f"Calculated replenishment quantities for {len(po_lines)} SKU(s).",
                "purchase_orders": po_lines,
            }
        )
        steps.append(
            {
                "step": 3,
                "tool": "alert_dispatcher",
                "finding": f"Recorded {len(actions_taken)} restock recommendation alert(s).",
            }
        )
        summary = f"Restock Planner identified {len(low_items)} low-stock SKUs and prepared {len(po_lines)} PO drafts."

    else:  # wastage_mitigation
        goal = "Quantify financial wastage exposure and prioritize FEFO shelf rotation."
        expiry = get_expiry_and_wastage(conn, store_id=store_id, warning_days=threshold_days)
        s = expiry["summary"]
        steps.append(
            {
                "step": 1,
                "tool": "wastage_estimator",
                "finding": (
                    f"Projected wastage: ₹{s['projected_wastage_cost']:,.2f} cost / "
                    f"₹{s['projected_wastage_retail']:,.2f} retail across "
                    f"{s['expired_batch_count'] + s['near_expiry_batch_count']} at-risk batches."
                ),
            }
        )
        top_risk = sorted(
            expiry["near_expiry_batches"] + expiry["expired_batches"],
            key=lambda b: b["estimated_waste_cost"],
            reverse=True,
        )[:5]
        for b in top_risk:
            actions_taken.append(
                f"FEFO front-face {b['batch_code']} ({b['product_name']}, ₹{b['estimated_waste_cost']:,.2f} at risk)"
            )
        steps.append(
            {
                "step": 2,
                "tool": "fefo_prioritizer",
                "finding": f"Ranked top {len(top_risk)} high-impact batches for immediate shelf rotation.",
            }
        )
        summary = (
            f"Wastage Mitigation evaluated ₹{s['projected_wastage_cost']:,.2f} in at-risk cost "
            f"and prioritized {len(top_risk)} batches."
        )

    cur = conn.execute(
        """
        INSERT INTO agent_runs (store_id, workflow_name, goal, status, steps_json, summary)
        VALUES (?, ?, ?, 'completed', ?, ?)
        """,
        (store_id, workflow, goal, json.dumps(steps), summary),
    )
    conn.commit()

    return {
        "id": cur.lastrowid,
        "workflow_name": workflow,
        "goal": goal,
        "status": "completed",
        "steps": steps,
        "actions_taken": actions_taken,
        "summary": summary,
    }
