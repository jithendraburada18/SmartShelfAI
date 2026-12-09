"""Module 10: Reports and Analytics service (tenant-isolated by store_id)."""

import csv
import io
import sqlite3
from typing import Any, Dict, List

from app.services.alert_service import list_alerts
from app.services.expiry_service import get_expiry_and_wastage
from app.services.mba_service import run_market_basket_analysis
from app.services.product_service import list_products


def get_overview_report(conn: sqlite3.Connection, store_id: int) -> Dict[str, Any]:
    products = list_products(conn, store_id=store_id)
    expiry = get_expiry_and_wastage(conn, store_id=store_id, warning_days=3)
    mba = run_market_basket_analysis(
        conn, store_id=store_id, algorithm="fpgrowth", min_support=0.15, min_confidence=0.5
    )
    active_alerts = list_alerts(conn, store_id=store_id, status_filter="active")

    total_units = sum(p["total_stock"] for p in products)
    total_retail_value = round(sum(p["total_stock"] * p["unit_price"] for p in products), 2)
    total_cost_value = round(sum(p["total_stock"] * p["cost_price"] for p in products), 2)
    low_stock_count = sum(1 for p in products if p["total_stock"] <= p["reorder_level"])

    category_map: Dict[str, Dict[str, Any]] = {}
    for p in products:
        cat = p["category"]
        if cat not in category_map:
            category_map[cat] = {"category": cat, "sku_count": 0, "total_units": 0, "retail_value": 0.0}
        category_map[cat]["sku_count"] += 1
        category_map[cat]["total_units"] += p["total_stock"]
        category_map[cat]["retail_value"] = round(
            category_map[cat]["retail_value"] + p["total_stock"] * p["unit_price"], 2
        )

    tx_stats = conn.execute(
        "SELECT COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS revenue FROM transactions WHERE store_id = ?",
        (store_id,),
    ).fetchone()

    return {
        "kpis": {
            "total_products": len(products),
            "total_units_in_stock": total_units,
            "total_retail_value": total_retail_value,
            "total_cost_value": total_cost_value,
            "low_stock_skus": low_stock_count,
            "near_expiry_batches": expiry["summary"]["near_expiry_batch_count"],
            "expired_batches": expiry["summary"]["expired_batch_count"],
            "projected_wastage_cost": expiry["summary"]["projected_wastage_cost"],
            "active_alerts": len(active_alerts),
            "transaction_count": tx_stats["count"],
            "recorded_revenue": round(float(tx_stats["revenue"]), 2),
            "association_rules_count": len(mba["rules"]),
        },
        "category_breakdown": sorted(
            category_map.values(), key=lambda c: c["retail_value"], reverse=True
        ),
        "wastage_summary": expiry["summary"],
        "top_basket_rules": mba["rules"][:5],
    }


def export_inventory_csv(conn: sqlite3.Connection, store_id: int) -> str:
    products: List[Dict[str, Any]] = list_products(conn, store_id=store_id)
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        ["SKU", "Name", "Category", "Unit", "Selling Price (INR)", "Purchase Cost (INR)", "Total Stock", "Reorder Level"]
    )
    for p in products:
        writer.writerow(
            [
                p["sku"],
                p["name"],
                p["category"],
                p["unit"],
                p["unit_price"],
                p["cost_price"],
                p["total_stock"],
                p["reorder_level"],
            ]
        )
    return buffer.getvalue()
