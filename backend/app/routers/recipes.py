"""Module 4: Recipe Database & Expiry-Based Recipe Combo Optimization routes."""

import sqlite3
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, status

from app.deps import get_db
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
    conn: sqlite3.Connection = Depends(get_db),
) -> list:
    return recipe_service.list_recipes(conn, product_id=product_id)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_recipe(
    payload: RecipeCreate,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return recipe_service.create_recipe(conn, payload)


@router.get("/combos")
def list_recipe_combos(
    window_days: int = Query(default=3, ge=1, le=30),
    status_filter: Optional[
        Literal["all", "recommended", "pending_approval", "approved", "active", "rejected", "expired"]
    ] = Query(default=None, alias="status"),
    refresh: bool = Query(default=False),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return combo_service.get_combos_dashboard(
        conn,
        window_days=window_days,
        status_filter=status_filter,
        auto_generate=True,
        force_refresh=refresh,
    )


@router.post("/combos/generate")
def generate_recipe_combos(
    payload: ComboGenerateRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return combo_service.generate_and_persist_combos(conn, window_days=payload.window_days)


@router.patch("/combos/{combo_id}")
def update_recipe_combo(
    combo_id: int,
    payload: ComboUpdateRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return combo_service.update_combo(conn, combo_id, payload)


@router.get("/pairings/{product_id}")
def get_product_pairings(
    product_id: int,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return recipe_service.get_recipe_pairings_for_product(conn, product_id)


@router.put("/{recipe_id}")
def update_recipe(
    recipe_id: int,
    payload: RecipeUpdate,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return recipe_service.update_recipe(conn, recipe_id, payload)


@router.delete("/{recipe_id}")
def delete_recipe(
    recipe_id: int,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return recipe_service.delete_recipe(conn, recipe_id)
