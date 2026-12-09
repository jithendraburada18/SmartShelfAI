"""Module 4: Recipe Database & Expiry-Based Recipe Combo Optimization routes."""

import sqlite3
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, status

from app.deps import get_current_store_id, get_db
from app.schemas import (
    ComboGenerateRequest,
    ComboUpdateRequest,
    RecipeCreate,
    RecipeUpdate,
)
from app.services import combo_service, recipe_service

router = APIRouter(prefix="/api/recipes", tags=["Recipes"])


@router.get("")
def list_recipes(
    product_id: Optional[int] = Query(default=None),
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> list:
    return recipe_service.list_recipes(conn, store_id=store_id, product_id=product_id)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_recipe(
    payload: RecipeCreate,
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return recipe_service.create_recipe(conn, store_id=store_id, payload=payload)


@router.get("/combos")
def list_recipe_combos(
    window_days: int = Query(default=3, ge=1, le=30),
    status_filter: Optional[
        Literal["all", "recommended", "pending_approval", "approved", "active", "rejected", "expired"]
    ] = Query(default=None, alias="status"),
    refresh: bool = Query(default=False),
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return combo_service.get_combos_dashboard(
        conn,
        store_id=store_id,
        window_days=window_days,
        status_filter=status_filter,
        auto_generate=True,
        force_refresh=refresh,
    )


@router.post("/combos/generate")
def generate_recipe_combos(
    payload: ComboGenerateRequest,
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return combo_service.generate_and_persist_combos(
        conn, store_id=store_id, window_days=payload.window_days
    )


@router.patch("/combos/{combo_id}")
def update_recipe_combo(
    combo_id: int,
    payload: ComboUpdateRequest,
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return combo_service.update_combo(
        conn, store_id=store_id, combo_id=combo_id, payload=payload
    )


@router.get("/pairings/{product_id}")
def get_product_pairings(
    product_id: int,
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return recipe_service.get_recipe_pairings_for_product(
        conn, store_id=store_id, product_id=product_id
    )


@router.put("/{recipe_id}")
def update_recipe(
    recipe_id: int,
    payload: RecipeUpdate,
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return recipe_service.update_recipe(
        conn, store_id=store_id, recipe_id=recipe_id, payload=payload
    )


@router.delete("/{recipe_id}")
def delete_recipe(
    recipe_id: int,
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return recipe_service.delete_recipe(conn, store_id=store_id, recipe_id=recipe_id)
