"""Module 6: Combined AI Recommendation Engine routes."""

import sqlite3
from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.deps import get_current_store_id, get_db
from app.schemas import RecommendationQuery
from app.services import recommendation_service

router = APIRouter(prefix="/api/recommendations", tags=["AI Recommendations"])


@router.get("")
def get_recommendations(
    product_id: Optional[int] = Query(default=None, gt=0),
    query: Optional[str] = Query(default=None, max_length=300),
    limit: int = Query(default=6, gt=0, le=25),
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return recommendation_service.generate_recommendations(
        conn, store_id=store_id, product_id=product_id, query=query, limit=limit
    )


@router.post("")
def query_recommendations(
    payload: RecommendationQuery,
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return recommendation_service.generate_recommendations(
        conn,
        store_id=store_id,
        product_id=payload.product_id,
        query=payload.query,
        limit=payload.limit,
    )
