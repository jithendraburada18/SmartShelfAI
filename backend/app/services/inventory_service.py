"""Module 2: Inventory and Batch Management service (FEFO + Profit Margin Priority)."""

from datetime import date
import sqlite3
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status

from app.config import ist_today
from app.schemas import BatchAdjust, BatchCreate, BatchUpdate


def _classify_urgency(days_until_expiry: int) -> Tuple[int, str]:
    """Return (urgency_bucket, priority_status) following FEFO rules."""
    if days_until_expiry < 0:
        return 0, "Expired"
    if days_until_expiry == 0:
        return 1, "Expires Today"
    if days_until_expiry == 1:
        return 2, "Expires Tomorrow"
    if days_until_expiry <= 3:
        return 3, "Critical (2–3 days)"
    if days_until_expiry <= 7:
        return 4, "Warning (4–7 days)"
    if days_until_expiry <= 15:
        return 5, "Safe Stock"
    return 6, "Safe Stock"


def _enrich_batch(row: sqlite3.Row) -> Dict[str, Any]:
    item = dict(row)
    exp = date.fromisoformat(item["expiry_date"])
    days_left = (exp - ist_today()).days
    urgency_bucket, priority_status = _classify_urgency(days_left)

    selling_price = float(item.get("selling_price") or 0.0)
    purchase_cost = float(item.get("purchase_cost") or 0.0)

    # Calculate margin strictly from product master data; handle missing/invalid values safely
    if selling_price > 0 and purchase_cost > 0:
        gross_profit = round(selling_price - purchase_cost, 2)
        margin_pct = round(((selling_price - purchase_cost) / selling_price) * 100, 2)
        margin_available = True
    else:
        gross_profit = None
        margin_pct = None
        margin_available = False

    item["manufacturer_batch_number"] = str(item.get("manufacturer_batch_number") or "")
    item["manufacturing_date"] = item.get("manufacturing_date") or None
    item["days_until_expiry"] = days_left
    item["urgency_bucket"] = urgency_bucket
    item["priority_status"] = priority_status
    item["selling_price"] = selling_price
    item["purchase_cost"] = purchase_cost
    item["gross_profit_per_unit"] = gross_profit
    item["gross_profit_margin_pct"] = margin_pct
    item["margin_available"] = margin_available
    return item


def _batch_sort_key(batch: Dict[str, Any]) -> Tuple[int, int, float, str, str]:
    """Priority:
    1. Expiry urgency (ascending days remaining)
    2. Profit margin (descending, valid margins before unavailable)
    3. Expiry date (earliest first)
    4. Product name (alphabetical)
    """
    margin_rank = 0 if batch["margin_available"] else 1
    neg_margin = -(batch["gross_profit_margin_pct"] or 0.0)
    return (
        batch["days_until_expiry"],
        margin_rank,
        neg_margin,
        batch["expiry_date"],
        batch["product_name"].lower(),
    )


def list_batches(
    conn: sqlite3.Connection,
    store_id: int,
    product_id: Optional[int] = None,
    include_empty: bool = False,
) -> List[Dict[str, Any]]:
    query = """
        SELECT
            b.*,
            p.name AS product_name,
            p.sku AS product_sku,
            p.category AS category,
            p.unit AS unit,
            p.unit_price AS selling_price,
            p.cost_price AS purchase_cost
        FROM batches b
        JOIN products p ON p.id = b.product_id AND p.store_id = b.store_id
        WHERE b.store_id = ?
    """
    params: List[Any] = [store_id]
    if product_id is not None:
        query += " AND b.product_id = ?"
        params.append(product_id)
    if not include_empty:
        query += " AND b.quantity > 0"

    rows = conn.execute(query, params).fetchall()
    enriched = [_enrich_batch(r) for r in rows]
    enriched.sort(key=_batch_sort_key)
    return enriched


def get_batch(conn: sqlite3.Connection, store_id: int, batch_id: int) -> Dict[str, Any]:
    row = conn.execute(
        """
        SELECT
            b.*,
            p.name AS product_name,
            p.sku AS product_sku,
            p.category AS category,
            p.unit AS unit,
            p.unit_price AS selling_price,
            p.cost_price AS purchase_cost
        FROM batches b
        JOIN products p ON p.id = b.product_id AND p.store_id = b.store_id
        WHERE b.id = ? AND b.store_id = ?
        """,
        (batch_id, store_id),
    ).fetchone()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Batch {batch_id} not found",
        )
    return _enrich_batch(row)


def create_batch(
    conn: sqlite3.Connection,
    store_id: int,
    payload: BatchCreate,
) -> Dict[str, Any]:
    product = conn.execute(
        "SELECT id, cost_price FROM products WHERE id = ? AND store_id = ?",
        (payload.product_id, store_id),
    ).fetchone()
    if not product:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product {payload.product_id} not found",
        )

    existing = conn.execute(
        "SELECT id FROM batches WHERE store_id = ? AND LOWER(batch_code) = LOWER(?)",
        (store_id, payload.batch_code.strip()),
    ).fetchone()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Batch code '{payload.batch_code}' already exists",
        )

    cost_per_unit = (
        payload.cost_per_unit
        if payload.cost_per_unit is not None
        else float(product["cost_price"])
    )

    cur = conn.execute(
        """
        INSERT INTO batches (
            store_id, product_id, batch_code, manufacturer_batch_number, quantity, initial_quantity,
            manufacturing_date, arrival_date, expiry_date, supplier, cost_per_unit, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            store_id,
            payload.product_id,
            payload.batch_code.strip().upper(),
            payload.manufacturer_batch_number.strip(),
            payload.quantity,
            payload.quantity,
            payload.manufacturing_date.isoformat() if payload.manufacturing_date else "",
            payload.arrival_date.isoformat(),
            payload.expiry_date.isoformat(),
            payload.supplier.strip() or "Andhra Pradesh Grocery Distributors",
            cost_per_unit,
            payload.notes.strip(),
        ),
    )
    conn.commit()
    return get_batch(conn, store_id, cur.lastrowid)


def update_batch(
    conn: sqlite3.Connection,
    store_id: int,
    batch_id: int,
    payload: BatchUpdate,
) -> Dict[str, Any]:
    """Update editable metadata, dates, pricing, or quantity of an existing batch."""
    existing = get_batch(conn, store_id, batch_id)
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        return existing

    if "batch_code" in updates and updates["batch_code"] is not None:
        normalized_code = updates["batch_code"].strip().upper()
        dup = conn.execute(
            "SELECT id FROM batches WHERE store_id = ? AND LOWER(batch_code) = LOWER(?) AND id != ?",
            (store_id, normalized_code, batch_id),
        ).fetchone()
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Batch code '{normalized_code}' already exists",
            )
        updates["batch_code"] = normalized_code

    effective_arrival = updates.get("arrival_date") or date.fromisoformat(existing["arrival_date"])
    effective_expiry = updates.get("expiry_date") or date.fromisoformat(existing["expiry_date"])
    if effective_expiry < effective_arrival:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="expiry_date cannot be earlier than arrival_date",
        )

    if "manufacturing_date" in updates:
        effective_mfg = updates["manufacturing_date"]
    elif existing.get("manufacturing_date"):
        effective_mfg = date.fromisoformat(existing["manufacturing_date"])
    else:
        effective_mfg = None

    if effective_mfg and effective_expiry < effective_mfg:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="expiry_date cannot be earlier than manufacturing_date",
        )

    if "manufacturer_batch_number" in updates and updates["manufacturer_batch_number"] is not None:
        updates["manufacturer_batch_number"] = updates["manufacturer_batch_number"].strip()
    if "supplier" in updates and updates["supplier"] is not None:
        updates["supplier"] = updates["supplier"].strip() or "Andhra Pradesh Grocery Distributors"
    if "notes" in updates and updates["notes"] is not None:
        updates["notes"] = updates["notes"].strip()
    if "arrival_date" in updates and updates["arrival_date"] is not None:
        updates["arrival_date"] = updates["arrival_date"].isoformat()
    if "expiry_date" in updates and updates["expiry_date"] is not None:
        updates["expiry_date"] = updates["expiry_date"].isoformat()
    if "manufacturing_date" in updates:
        updates["manufacturing_date"] = (
            updates["manufacturing_date"].isoformat() if updates["manufacturing_date"] else ""
        )

    set_clauses = [f"{col} = ?" for col in updates.keys()]
    values = list(updates.values()) + [batch_id, store_id]
    conn.execute(
        f"UPDATE batches SET {', '.join(set_clauses)} WHERE id = ? AND store_id = ?",
        values,
    )
    conn.commit()
    return get_batch(conn, store_id, batch_id)


def delete_batch(conn: sqlite3.Connection, store_id: int, batch_id: int) -> Dict[str, Any]:
    """Remove a batch from the database while preserving referential integrity."""
    batch = get_batch(conn, store_id, batch_id)
    conn.execute("DELETE FROM batches WHERE id = ? AND store_id = ?", (batch_id, store_id))
    conn.commit()
    return {"deleted": True, "id": batch_id, "batch_code": batch["batch_code"]}


def adjust_batch_quantity(
    conn: sqlite3.Connection,
    store_id: int,
    batch_id: int,
    payload: BatchAdjust,
) -> Dict[str, Any]:
    batch = get_batch(conn, store_id, batch_id)
    new_qty = batch["quantity"] + payload.delta
    if new_qty < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Insufficient batch quantity: available {batch['quantity']}, requested delta {payload.delta}",
        )

    note_suffix = f" [{payload.reason}: {payload.delta:+d}]"
    updated_notes = (batch["notes"] + note_suffix).strip()[:300]
    conn.execute(
        "UPDATE batches SET quantity = ?, notes = ? WHERE id = ? AND store_id = ?",
        (new_qty, updated_notes, batch_id, store_id),
    )
    conn.commit()
    return get_batch(conn, store_id, batch_id)


def get_loss_prevention_recommendations(
    conn: sqlite3.Connection,
    store_id: int,
) -> List[Dict[str, Any]]:
    """Generate database-driven vendor recommendations from active batches and margins."""
    batches = list_batches(conn, store_id=store_id, include_empty=False)
    recommendations: List[Dict[str, Any]] = []

    # 1. Expired batches: never recommend selling; instruct disposal
    expired = [b for b in batches if b["days_until_expiry"] < 0]
    for b in expired[:2]:
        recommendations.append(
            {
                "type": "expired_disposal",
                "severity": "critical",
                "product_name": b["product_name"],
                "batch_code": b["batch_code"],
                "message": (
                    f"{b['product_name']} (Batch {b['batch_code']}, {b['quantity']} {b['unit']}) has expired. "
                    "Remove it from sale and follow appropriate disposal procedures."
                ),
            }
        )

    # 2. Expiring today: immediate FEFO attention
    expiring_today = [b for b in batches if b["days_until_expiry"] == 0]
    for b in expiring_today[:2]:
        recommendations.append(
            {
                "type": "expires_today",
                "severity": "critical",
                "product_name": b["product_name"],
                "batch_code": b["batch_code"],
                "message": (
                    f"{b['product_name']} (Batch {b['batch_code']}, {b['quantity']} {b['unit']}) expires today. "
                    "Prioritize this batch for immediate attention."
                ),
            }
        )

    # 3. Expiring tomorrow or within 2-3 days: suggest vendor-approved discount
    near_expiry = [b for b in batches if 1 <= b["days_until_expiry"] <= 3]
    for b in near_expiry[:2]:
        when_text = "tomorrow" if b["days_until_expiry"] == 1 else f"in {b['days_until_expiry']} days"
        recommendations.append(
            {
                "type": "discount_suggestion",
                "severity": "warning",
                "product_name": b["product_name"],
                "batch_code": b["batch_code"],
                "message": (
                    f"{b['product_name']} (Batch {b['batch_code']}) expires {when_text}. "
                    "Consider a suitable discount to reduce potential wastage."
                ),
            }
        )

    # 4. High profit margin product stock insight (sellable products only)
    prod_rows = conn.execute(
        """
        SELECT
            p.id, p.name, p.unit, p.unit_price, p.cost_price, p.reorder_level,
            COALESCE(SUM(b.quantity), 0) AS total_stock
        FROM products p
        LEFT JOIN batches b ON b.product_id = p.id AND b.store_id = p.store_id
        WHERE p.store_id = ? AND p.unit_price > 0 AND p.cost_price > 0
        GROUP BY p.id
        """,
        (store_id,),
    ).fetchall()

    high_margin_items = []
    for p in prod_rows:
        margin = ((p["unit_price"] - p["cost_price"]) / p["unit_price"]) * 100
        if margin >= 25.0:
            high_margin_items.append((margin, dict(p)))
    high_margin_items.sort(key=lambda x: x[0], reverse=True)

    if high_margin_items:
        top_margin, top_prod = high_margin_items[0]
        if top_prod["total_stock"] <= top_prod["reorder_level"]:
            msg = (
                f"{top_prod['name']} has a high profit margin ({top_margin:.1f}%) and low stock "
                f"({top_prod['total_stock']} {top_prod['unit']}). Consider restocking to protect margins."
            )
        else:
            msg = (
                f"{top_prod['name']} has a high profit margin ({top_margin:.1f}%). "
                "Maintain adequate stock."
            )
        recommendations.append(
            {
                "type": "margin_stock",
                "severity": "info",
                "product_name": top_prod["name"],
                "batch_code": None,
                "message": msg,
            }
        )

    return recommendations
