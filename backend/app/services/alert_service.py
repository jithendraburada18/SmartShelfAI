"""Module 9: Alerts and Notifications service (tenant-isolated)."""

from datetime import date
import sqlite3
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status

from app.services.expiry_service import get_expiry_and_wastage
from app.services.product_service import list_products


def list_alerts(
    conn: sqlite3.Connection,
    store_id: int,
    status_filter: Optional[str] = None,
) -> List[Dict[str, Any]]:
    query = "SELECT * FROM alerts WHERE store_id = ?"
    params: List[Any] = [store_id]
    if status_filter:
        query += " AND status = ?"
        params.append(status_filter)
    query += " ORDER BY CASE severity WHEN 'critical' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END, id DESC"
    rows = conn.execute(query, params).fetchall()
    return [dict(r) for r in rows]


def _upsert_active_alert(
    conn: sqlite3.Connection,
    store_id: int,
    alert_type: str,
    severity: str,
    title: str,
    message: str,
    product_id: Optional[int] = None,
    batch_id: Optional[int] = None,
) -> bool:
    existing = conn.execute(
        """
        SELECT id FROM alerts
        WHERE store_id = ?
          AND alert_type = ?
          AND COALESCE(product_id, -1) = COALESCE(?, -1)
          AND COALESCE(batch_id, -1) = COALESCE(?, -1)
          AND status = 'active'
        """,
        (store_id, alert_type, product_id, batch_id),
    ).fetchone()
    if existing:
        conn.execute(
            "UPDATE alerts SET severity = ?, title = ?, message = ? WHERE id = ? AND store_id = ?",
            (severity, title, message, existing["id"], store_id),
        )
        return False

    conn.execute(
        """
        INSERT INTO alerts (store_id, alert_type, severity, title, message, product_id, batch_id, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active')
        """,
        (store_id, alert_type, severity, title, message, product_id, batch_id),
    )
    return True


def sync_inventory_alerts(
    conn: sqlite3.Connection,
    store_id: int,
    warning_days: int = 3,
) -> Dict[str, Any]:
    created = 0
    products = list_products(conn, store_id=store_id)
    for p in products:
        if p["total_stock"] <= p["reorder_level"]:
            sev = "critical" if p["total_stock"] == 0 else "warning"
            if _upsert_active_alert(
                conn,
                store_id=store_id,
                alert_type="low_stock",
                severity=sev,
                title=f"Low stock: {p['name']}",
                message=f"Stock is {p['total_stock']} {p['unit']} (reorder level: {p['reorder_level']}).",
                product_id=p["id"],
            ):
                created += 1

    expiry = get_expiry_and_wastage(conn, store_id=store_id, warning_days=warning_days)
    for b in expiry["expired_batches"]:
        exp_fmt = date.fromisoformat(b["expiry_date"]).strftime("%d-%m-%Y")
        if _upsert_active_alert(
            conn,
            store_id=store_id,
            alert_type="expired",
            severity="critical",
            title=f"Expired batch: {b['product_name']} ({b['batch_code']})",
            message=f"{b['quantity']} {b.get('unit', 'units')} expired on {exp_fmt}. Est. loss: ₹{b['cost_value']:,.2f}.",
            product_id=b["product_id"],
            batch_id=b["id"],
        ):
            created += 1

    for b in expiry["near_expiry_batches"]:
        sev = "critical" if b["days_until_expiry"] <= 1 else "warning"
        when_label = b.get("expiry_label", f"in {b['days_until_expiry']} day(s)")
        exp_fmt = date.fromisoformat(b["expiry_date"]).strftime("%d-%m-%Y")
        if _upsert_active_alert(
            conn,
            store_id=store_id,
            alert_type="near_expiry",
            severity=sev,
            title=f"{when_label}: {b['product_name']} ({b['batch_code']})",
            message=(
                f"{b['quantity']} {b.get('unit', 'units')} ({when_label}, {exp_fmt}). "
                f"Prioritize FEFO sale; suggested discount: {b['suggested_discount_pct']}%."
            ),
            product_id=b["product_id"],
            batch_id=b["id"],
        ):
            created += 1

    conn.commit()
    return {
        "created_count": created,
        "alerts": list_alerts(conn, store_id=store_id),
    }


def update_alert_status(
    conn: sqlite3.Connection,
    store_id: int,
    alert_id: int,
    new_status: str,
) -> Dict[str, Any]:
    row = conn.execute(
        "SELECT id FROM alerts WHERE id = ? AND store_id = ?",
        (alert_id, store_id),
    ).fetchone()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Alert {alert_id} not found",
        )
    if new_status == "resolved":
        conn.execute(
            "UPDATE alerts SET status = ?, resolved_at = datetime('now') WHERE id = ? AND store_id = ?",
            (new_status, alert_id, store_id),
        )
    else:
        conn.execute(
            "UPDATE alerts SET status = ?, resolved_at = NULL WHERE id = ? AND store_id = ?",
            (new_status, alert_id, store_id),
        )
    conn.commit()
    return dict(
        conn.execute(
            "SELECT * FROM alerts WHERE id = ? AND store_id = ?",
            (alert_id, store_id),
        ).fetchone()
    )
