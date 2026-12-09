"""Health check endpoint."""

import sqlite3

from fastapi import APIRouter, Depends

from app.config import get_settings
from app.deps import get_db
from app.services.auth_service import is_firebase_configured

router = APIRouter(tags=["Health"])


@router.get("/health")
def health_check(conn: sqlite3.Connection = Depends(get_db)) -> dict:
    settings = get_settings()
    product_count = conn.execute("SELECT COUNT(*) AS cnt FROM products").fetchone()["cnt"]
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "region": settings.region,
        "timezone": settings.timezone,
        "currency": settings.currency_code,
        "database": "sqlite3",
        "firebase_configured": is_firebase_configured(),
        "groq_configured": bool(settings.groq_api_key.strip()),
        "product_count": product_count,
    }
