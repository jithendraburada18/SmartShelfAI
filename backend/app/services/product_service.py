"""Module 1: Grocery Product Management service (tenant-isolated by store_id)."""

import sqlite3
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status

from app.schemas import ProductCreate, ProductUpdate


def list_products(
    conn: sqlite3.Connection,
    store_id: int,
    category: Optional[str] = None,
    search: Optional[str] = None,
) -> List[Dict[str, Any]]:
    query = """
        SELECT
            p.*,
            COALESCE(SUM(b.quantity), 0) AS total_stock
        FROM products p
        LEFT JOIN batches b ON b.product_id = p.id AND b.store_id = p.store_id
        WHERE p.store_id = ?
    """
    params: List[Any] = [store_id]
    if category:
        query += " AND LOWER(p.category) = LOWER(?)"
        params.append(category.strip())
    if search:
        query += " AND (LOWER(p.name) LIKE LOWER(?) OR LOWER(p.sku) LIKE LOWER(?))"
        term = f"%{search.strip()}%"
        params.extend([term, term])

    query += " GROUP BY p.id ORDER BY p.name ASC"
    rows = conn.execute(query, params).fetchall()
    return [dict(r) for r in rows]


def get_product(conn: sqlite3.Connection, store_id: int, product_id: int) -> Dict[str, Any]:
    row = conn.execute(
        """
        SELECT
            p.*,
            COALESCE(SUM(b.quantity), 0) AS total_stock
        FROM products p
        LEFT JOIN batches b ON b.product_id = p.id AND b.store_id = p.store_id
        WHERE p.id = ? AND p.store_id = ?
        GROUP BY p.id
        """,
        (product_id, store_id),
    ).fetchone()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product {product_id} not found",
        )
    return dict(row)


def create_product(
    conn: sqlite3.Connection,
    store_id: int,
    payload: ProductCreate,
) -> Dict[str, Any]:
    existing = conn.execute(
        "SELECT id FROM products WHERE store_id = ? AND LOWER(sku) = LOWER(?)",
        (store_id, payload.sku.strip()),
    ).fetchone()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Product with SKU '{payload.sku}' already exists",
        )

    cur = conn.execute(
        """
        INSERT INTO products (
            store_id, sku, name, category, unit, unit_price, cost_price,
            reorder_level, default_shelf_life_days, description
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            store_id,
            payload.sku.strip().upper(),
            payload.name.strip(),
            payload.category.strip(),
            payload.unit.strip(),
            payload.unit_price,
            payload.cost_price,
            payload.reorder_level,
            payload.default_shelf_life_days,
            payload.description.strip(),
        ),
    )
    conn.commit()
    return get_product(conn, store_id, cur.lastrowid)


def update_product(
    conn: sqlite3.Connection,
    store_id: int,
    product_id: int,
    payload: ProductUpdate,
) -> Dict[str, Any]:
    get_product(conn, store_id, product_id)
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        return get_product(conn, store_id, product_id)

    set_clauses = [f"{col} = ?" for col in updates.keys()]
    set_clauses.append("updated_at = datetime('now')")
    values = list(updates.values()) + [product_id, store_id]

    conn.execute(
        f"UPDATE products SET {', '.join(set_clauses)} WHERE id = ? AND store_id = ?",
        values,
    )
    conn.commit()
    return get_product(conn, store_id, product_id)


def delete_product(conn: sqlite3.Connection, store_id: int, product_id: int) -> Dict[str, Any]:
    product = get_product(conn, store_id, product_id)
    conn.execute("DELETE FROM products WHERE id = ? AND store_id = ?", (product_id, store_id))
    conn.commit()
    return {"deleted": True, "id": product_id, "sku": product["sku"]}
