"""Module 4: Recipe Database CRUD and Ingredient Pairing service (tenant-isolated)."""

import json
import sqlite3
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status

from app.schemas import RecipeCreate, RecipeIngredientIn, RecipeUpdate


def _validate_recipe_products(
    conn: sqlite3.Connection,
    store_id: int,
    ingredients: List[RecipeIngredientIn],
) -> None:
    """Verify all primary and alternative ingredient product IDs belong to the current store."""
    all_ids = []
    for ing in ingredients:
        all_ids.append(ing.product_id)
        all_ids.extend(ing.alternative_product_ids)
    unique_ids = list(dict.fromkeys(all_ids))
    if not unique_ids:
        return
    placeholders = ",".join("?" for _ in unique_ids)
    found = conn.execute(
        f"SELECT id FROM products WHERE store_id = ? AND id IN ({placeholders})",
        [store_id, *unique_ids],
    ).fetchall()
    found_ids = {r["id"] for r in found}
    missing = [pid for pid in unique_ids if pid not in found_ids]
    if missing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Ingredient products not found: {missing}",
        )


def _insert_recipe_ingredients(
    conn: sqlite3.Connection,
    recipe_id: int,
    ingredients: List[RecipeIngredientIn],
) -> None:
    seen_pids = set()
    for ing in ingredients:
        if ing.product_id in seen_pids:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Duplicate ingredient product_id {ing.product_id} in recipe",
            )
        seen_pids.add(ing.product_id)
        alts = [
            pid
            for pid in dict.fromkeys(ing.alternative_product_ids)
            if pid != ing.product_id
        ]
        conn.execute(
            """
            INSERT INTO recipe_ingredients (
                recipe_id, product_id, quantity_required, unit, is_optional, alternative_product_ids_json
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                recipe_id,
                ing.product_id,
                ing.quantity_required,
                ing.unit.strip(),
                int(ing.is_optional),
                json.dumps(alts),
            ),
        )


def list_recipes(
    conn: sqlite3.Connection,
    store_id: int,
    product_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    recipes = conn.execute(
        "SELECT * FROM recipes WHERE store_id = ? ORDER BY name ASC",
        (store_id,),
    ).fetchall()
    product_lookup = {
        r["id"]: dict(r)
        for r in conn.execute(
            """
            SELECT
                p.id, p.name, p.sku, p.unit_price, p.cost_price, p.unit,
                COALESCE((SELECT SUM(b.quantity) FROM batches b WHERE b.product_id = p.id AND b.store_id = p.store_id), 0) AS available_stock
            FROM products p
            WHERE p.store_id = ?
            """,
            (store_id,),
        ).fetchall()
    }
    results: List[Dict[str, Any]] = []

    for rec in recipes:
        ing_rows = conn.execute(
            """
            SELECT
                ri.product_id,
                ri.quantity_required,
                ri.unit,
                ri.is_optional,
                ri.alternative_product_ids_json,
                p.name AS product_name,
                p.sku AS product_sku,
                p.unit_price,
                p.cost_price,
                COALESCE((SELECT SUM(b.quantity) FROM batches b WHERE b.product_id = p.id AND b.store_id = p.store_id), 0) AS available_stock
            FROM recipe_ingredients ri
            JOIN products p ON p.id = ri.product_id AND p.store_id = ?
            WHERE ri.recipe_id = ?
            ORDER BY ri.is_optional ASC, p.name ASC
            """,
            (store_id, rec["id"]),
        ).fetchall()

        ingredients = []
        for r in ing_rows:
            try:
                alt_ids = json.loads(r["alternative_product_ids_json"] or "[]")
            except Exception:
                alt_ids = []
            alternatives = [
                {
                    "product_id": pid,
                    "product_name": product_lookup[pid]["name"],
                    "product_sku": product_lookup[pid]["sku"],
                    "unit_price": product_lookup[pid]["unit_price"],
                    "available_stock": product_lookup[pid]["available_stock"],
                }
                for pid in alt_ids
                if pid in product_lookup
            ]
            ingredients.append(
                {
                    "product_id": r["product_id"],
                    "product_name": r["product_name"],
                    "product_sku": r["product_sku"],
                    "quantity_required": r["quantity_required"],
                    "unit": r["unit"],
                    "is_optional": bool(r["is_optional"]),
                    "unit_price": r["unit_price"],
                    "cost_price": r["cost_price"],
                    "available_stock": r["available_stock"],
                    "in_stock": r["available_stock"] > 0,
                    "alternative_product_ids": [a["product_id"] for a in alternatives],
                    "alternatives": alternatives,
                }
            )

        if product_id is not None and not any(
            i["product_id"] == product_id or product_id in i["alternative_product_ids"]
            for i in ingredients
        ):
            continue

        required = [i for i in ingredients if not i["is_optional"]]
        in_stock_req = sum(1 for i in required if i["in_stock"])
        readiness_pct = round((in_stock_req / len(required)) * 100, 1) if required else 100.0
        bundle_price = round(sum(i["unit_price"] * i["quantity_required"] for i in ingredients), 2)

        results.append(
            {
                "id": rec["id"],
                "name": rec["name"],
                "cuisine": rec["cuisine"],
                "prep_time_minutes": rec["prep_time_minutes"],
                "description": rec["description"],
                "instructions": rec["instructions"],
                "ingredients": ingredients,
                "readiness_pct": readiness_pct,
                "bundle_price": bundle_price,
            }
        )

    return results


def get_recipe(conn: sqlite3.Connection, store_id: int, recipe_id: int) -> Dict[str, Any]:
    matches = [r for r in list_recipes(conn, store_id=store_id) if r["id"] == recipe_id]
    if not matches:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Recipe {recipe_id} not found",
        )
    return matches[0]


def create_recipe(
    conn: sqlite3.Connection,
    store_id: int,
    payload: RecipeCreate,
) -> Dict[str, Any]:
    existing = conn.execute(
        "SELECT id FROM recipes WHERE store_id = ? AND LOWER(name) = LOWER(?)",
        (store_id, payload.name.strip()),
    ).fetchone()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Recipe '{payload.name}' already exists",
        )

    _validate_recipe_products(conn, store_id, payload.ingredients)

    cur = conn.execute(
        """
        INSERT INTO recipes (store_id, name, cuisine, prep_time_minutes, description, instructions)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            store_id,
            payload.name.strip(),
            payload.cuisine.strip(),
            payload.prep_time_minutes,
            payload.description.strip(),
            payload.instructions.strip(),
        ),
    )
    recipe_id = cur.lastrowid
    _insert_recipe_ingredients(conn, recipe_id, payload.ingredients)

    conn.commit()
    return get_recipe(conn, store_id, recipe_id)


def update_recipe(
    conn: sqlite3.Connection,
    store_id: int,
    recipe_id: int,
    payload: RecipeUpdate,
) -> Dict[str, Any]:
    get_recipe(conn, store_id, recipe_id)
    updates = payload.model_dump(exclude_unset=True)

    if "name" in updates and updates["name"] is not None:
        trimmed = updates["name"].strip()
        dup = conn.execute(
            "SELECT id FROM recipes WHERE store_id = ? AND LOWER(name) = LOWER(?) AND id != ?",
            (store_id, trimmed, recipe_id),
        ).fetchone()
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Recipe '{trimmed}' already exists",
            )
        updates["name"] = trimmed

    ingredients_update = updates.pop("ingredients", None)
    if updates:
        for text_col in ("cuisine", "description", "instructions"):
            if text_col in updates and updates[text_col] is not None:
                updates[text_col] = updates[text_col].strip()
        set_clauses = [f"{col} = ?" for col in updates.keys()]
        values = list(updates.values()) + [recipe_id, store_id]
        conn.execute(
            f"UPDATE recipes SET {', '.join(set_clauses)} WHERE id = ? AND store_id = ?",
            values,
        )

    if ingredients_update is not None and payload.ingredients is not None:
        _validate_recipe_products(conn, store_id, payload.ingredients)
        conn.execute("DELETE FROM recipe_ingredients WHERE recipe_id = ?", (recipe_id,))
        _insert_recipe_ingredients(conn, recipe_id, payload.ingredients)

    conn.commit()
    return get_recipe(conn, store_id, recipe_id)


def delete_recipe(conn: sqlite3.Connection, store_id: int, recipe_id: int) -> Dict[str, Any]:
    rec = get_recipe(conn, store_id, recipe_id)
    conn.execute("DELETE FROM recipes WHERE id = ? AND store_id = ?", (recipe_id, store_id))
    conn.commit()
    return {"deleted": True, "id": recipe_id, "name": rec["name"]}


def get_recipe_pairings_for_product(
    conn: sqlite3.Connection,
    store_id: int,
    product_id: int,
) -> Dict[str, Any]:
    prod = conn.execute(
        "SELECT id, name, sku FROM products WHERE id = ? AND store_id = ?",
        (product_id, store_id),
    ).fetchone()
    if not prod:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Product {product_id} not found",
        )

    matching_recipes = list_recipes(conn, store_id=store_id, product_id=product_id)
    paired_items: Dict[int, Dict[str, Any]] = {}
    for rec in matching_recipes:
        for ing in rec["ingredients"]:
            if ing["product_id"] == product_id:
                continue
            pid = ing["product_id"]
            if pid not in paired_items:
                paired_items[pid] = {
                    "product_id": pid,
                    "product_name": ing["product_name"],
                    "product_sku": ing["product_sku"],
                    "unit_price": ing["unit_price"],
                    "available_stock": ing["available_stock"],
                    "recipes": [rec["name"]],
                }
            else:
                paired_items[pid]["recipes"].append(rec["name"])

    return {
        "product": dict(prod),
        "matching_recipes": matching_recipes,
        "paired_products": list(paired_items.values()),
    }
