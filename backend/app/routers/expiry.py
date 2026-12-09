"""Module 5: Expiry Monitoring and Wastage Estimation routes."""

import sqlite3

from fastapi import APIRouter, Depends, Query

from app.deps import get_current_store_id, get_db
from app.services import expiry_service

router = APIRouter(prefix="/api/expiry", tags=["Expiry & Wastage"])


@router.get("/summary")
def get_expiry_summary(
    warning_days: int = Query(default=3, ge=0, le=60),
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return expiry_service.get_expiry_and_wastage(conn, store_id=store_id, warning_days=warning_days)
