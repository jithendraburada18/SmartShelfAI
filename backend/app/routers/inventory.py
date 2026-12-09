"""Module 2: Inventory and Batch Management routes."""

import sqlite3
from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status

from app.deps import get_db
from app.schemas import BatchAdjust, BatchCreate, BatchOut, BatchUpdate
from app.services import inventory_service

router = APIRouter(prefix="/api/inventory", tags=["Inventory & Batches"])


@router.get("/batches", response_model=List[BatchOut])
def list_batches(
    product_id: Optional[int] = Query(default=None),
    include_empty: bool = Query(default=False),
    conn: sqlite3.Connection = Depends(get_db),
) -> list:
    return inventory_service.list_batches(
        conn, product_id=product_id, include_empty=include_empty
    )


@router.post("/batches", response_model=BatchOut, status_code=status.HTTP_201_CREATED)
def create_batch(payload: BatchCreate, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return inventory_service.create_batch(conn, payload)


@router.patch("/batches/{batch_id}/adjust", response_model=BatchOut)
def adjust_batch(
    batch_id: int,
    payload: BatchAdjust,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return inventory_service.adjust_batch_quantity(conn, batch_id, payload)


@router.put("/batches/{batch_id}", response_model=BatchOut)
def update_batch(
    batch_id: int,
    payload: BatchUpdate,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return inventory_service.update_batch(conn, batch_id, payload)


@router.delete("/batches/{batch_id}")
def delete_batch(batch_id: int, conn: sqlite3.Connection = Depends(get_db)) -> dict:
    return inventory_service.delete_batch(conn, batch_id)


@router.get("/recommendations")
def get_inventory_recommendations(conn: sqlite3.Connection = Depends(get_db)) -> list:
    return inventory_service.get_loss_prevention_recommendations(conn)
