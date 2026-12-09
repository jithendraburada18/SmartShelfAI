"""Module 9: Alerts and Notifications routes."""

import sqlite3
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query

from app.deps import get_current_store_id, get_db
from app.schemas import AlertStatusUpdate
from app.services import alert_service

router = APIRouter(prefix="/api/alerts", tags=["Alerts & Notifications"])


@router.get("")
def list_alerts(
    status: Optional[Literal["active", "acknowledged", "resolved"]] = Query(default=None),
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> list:
    return alert_service.list_alerts(conn, store_id=store_id, status_filter=status)


@router.post("/sync")
def sync_alerts(
    warning_days: int = Query(default=3, ge=0, le=60),
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return alert_service.sync_inventory_alerts(conn, store_id=store_id, warning_days=warning_days)


@router.patch("/{alert_id}")
def update_alert_status(
    alert_id: int,
    payload: AlertStatusUpdate,
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return alert_service.update_alert_status(
        conn, store_id=store_id, alert_id=alert_id, new_status=payload.status
    )
