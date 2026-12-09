"""Module 3: Market Basket Analysis routes."""

import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, Query, status

from app.deps import get_current_store_id, get_db
from app.schemas import TransactionCreate
from app.services import mba_service

router = APIRouter(prefix="/api/market-basket", tags=["Market Basket Analysis"])


@router.get("/rules")
def get_association_rules(
    algorithm: Literal["apriori", "fpgrowth"] = Query(default="fpgrowth"),
    min_support: float = Query(default=0.15, gt=0.0, le=1.0),
    min_confidence: float = Query(default=0.5, gt=0.0, le=1.0),
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return mba_service.run_market_basket_analysis(
        conn,
        store_id=store_id,
        algorithm=algorithm,
        min_support=min_support,
        min_confidence=min_confidence,
    )


@router.get("/transactions")
def list_transactions(
    limit: int = Query(default=50, gt=0, le=200),
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> list:
    return mba_service.list_transactions(conn, store_id=store_id, limit=limit)


@router.post("/transactions", status_code=status.HTTP_201_CREATED)
def record_transaction(
    payload: TransactionCreate,
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return mba_service.record_transaction(conn, store_id=store_id, payload=payload)
