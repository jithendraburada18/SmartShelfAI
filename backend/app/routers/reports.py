"""Module 10: Reports and Analytics routes."""

import sqlite3

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse

from app.deps import get_current_store_id, get_db
from app.services import report_service

router = APIRouter(prefix="/api/reports", tags=["Reports & Analytics"])


@router.get("/overview")
def get_overview(
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return report_service.get_overview_report(conn, store_id=store_id)


@router.get("/export/inventory.csv", response_class=PlainTextResponse)
def export_inventory_csv(
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> PlainTextResponse:
    csv_text = report_service.export_inventory_csv(conn, store_id=store_id)
    return PlainTextResponse(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=smartshelf_inventory.csv"},
    )
