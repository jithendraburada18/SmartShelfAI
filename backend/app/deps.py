"""FastAPI dependencies for database connections and verified multi-store auth."""

import sqlite3
from typing import Any, Dict, Generator, Optional

from fastapi import Depends, Header, HTTPException, status

from app.database import db_session
from app.services import auth_service


def get_db() -> Generator[sqlite3.Connection, None, None]:
    with db_session() as conn:
        yield conn


def get_verified_claims(
    authorization: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    """Extract Bearer Firebase ID token and verify it via Firebase Admin SDK."""
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Authorization header format. Expected Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return auth_service.verify_firebase_id_token(parts[1].strip())


def get_current_user(
    claims: Dict[str, Any] = Depends(get_verified_claims),
    conn: sqlite3.Connection = Depends(get_db),
) -> Dict[str, Any]:
    """Resolve authenticated user from verified Firebase UID."""
    return auth_service.upsert_user_from_claims(conn, claims)


def get_current_store(
    user: Dict[str, Any] = Depends(get_current_user),
    conn: sqlite3.Connection = Depends(get_db),
) -> Dict[str, Any]:
    """Resolve authorized store from database membership (never from client params)."""
    store = auth_service.get_user_store(conn, int(user["id"]))
    if not store:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Store registration required before accessing store resources.",
        )
    return store


def get_current_store_id(
    store: Dict[str, Any] = Depends(get_current_store),
) -> int:
    """Return authorized tenant store_id for protected data queries."""
    return int(store["id"])
