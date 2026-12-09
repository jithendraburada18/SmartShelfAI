"""Module 5: Expiry Monitoring and Wastage Estimation service (IST / FEFO)."""

from datetime import date
import sqlite3
from typing import Any, Dict, List

from app.config import ist_today


def _expiry_label(days_left: int, warning_days: int) -> str:
    if days_left < 0:
        return "Expired"
    if days_left == 0:
        return "Expiring Today"
    if days_left == 1:
        return "Expires Tomorrow"
    if days_left <= warning_days:
        return f"Expires in {days_left} Days"
    return "Safe Stock"


def get_expiry_and_wastage(
    conn: sqlite3.Connection,
    store_id: int,
    warning_days: int = 3,
) -> Dict[str, Any]:
    rows = conn.execute(
        """
        SELECT
            b.*,
            p.name AS product_name,
            p.sku AS product_sku,
            p.category AS category,
            p.unit AS unit,
            p.unit_price AS unit_price,
            p.cost_price AS product_cost_price
        FROM batches b
        JOIN products p ON p.id = b.product_id AND p.store_id = b.store_id
        WHERE b.store_id = ? AND b.quantity > 0
        ORDER BY b.expiry_date ASC, b.id ASC
        """,
        (store_id,),
    ).fetchall()

    today = ist_today()
    expired_batches: List[Dict[str, Any]] = []
    near_expiry_batches: List[Dict[str, Any]] = []
    healthy_batches: List[Dict[str, Any]] = []

    total_wastage_cost = 0.0
    total_wastage_retail = 0.0
    at_risk_cost = 0.0
    at_risk_retail = 0.0

    for row in rows:
        item = dict(row)
        exp_date = date.fromisoformat(item["expiry_date"])
        days_left = (exp_date - today).days
        unit_cost = item["cost_per_unit"] or item["product_cost_price"] or 0.0
        retail_val = round(item["quantity"] * item["unit_price"], 2)
        cost_val = round(item["quantity"] * unit_cost, 2)

        # Illustrative wastage probability model by remaining days
        if days_left < 0:
            risk_status = "expired"
            est_waste_rate = 1.0
            suggested_discount_pct = 100
        elif days_left <= 1:
            risk_status = "critical"
            est_waste_rate = 0.70
            suggested_discount_pct = 40
        elif days_left <= warning_days:
            risk_status = "near_expiry"
            est_waste_rate = 0.40
            suggested_discount_pct = 25
        else:
            risk_status = "healthy"
            est_waste_rate = 0.05
            suggested_discount_pct = 0

        est_waste_units = round(item["quantity"] * est_waste_rate, 1)
        est_waste_cost = round(cost_val * est_waste_rate, 2)
        est_waste_retail = round(retail_val * est_waste_rate, 2)

        enriched = {
            **item,
            "days_until_expiry": days_left,
            "expiry_label": _expiry_label(days_left, warning_days),
            "risk_status": risk_status,
            "retail_value": retail_val,
            "cost_value": cost_val,
            "estimated_waste_rate": est_waste_rate,
            "estimated_waste_units": est_waste_units,
            "estimated_waste_cost": est_waste_cost,
            "estimated_waste_retail": est_waste_retail,
            "suggested_discount_pct": suggested_discount_pct,
        }

        if days_left < 0:
            expired_batches.append(enriched)
            total_wastage_cost += cost_val
            total_wastage_retail += retail_val
        elif days_left <= warning_days:
            near_expiry_batches.append(enriched)
            at_risk_cost += est_waste_cost
            at_risk_retail += est_waste_retail
        else:
            healthy_batches.append(enriched)

    return {
        "warning_days": warning_days,
        "currency": "INR",
        "timezone": "Asia/Kolkata",
        "summary": {
            "expired_batch_count": len(expired_batches),
            "near_expiry_batch_count": len(near_expiry_batches),
            "healthy_batch_count": len(healthy_batches),
            "expired_cost_loss": round(total_wastage_cost, 2),
            "expired_retail_loss": round(total_wastage_retail, 2),
            "projected_wastage_cost": round(total_wastage_cost + at_risk_cost, 2),
            "projected_wastage_retail": round(total_wastage_retail + at_risk_retail, 2),
        },
        "expired_batches": expired_batches,
        "near_expiry_batches": near_expiry_batches,
        "healthy_batches": healthy_batches,
    }
