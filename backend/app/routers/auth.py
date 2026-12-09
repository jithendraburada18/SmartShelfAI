"""Module 11: Authentication & Separate Store Account routes."""

import sqlite3
from typing import Optional

from fastapi import APIRouter, Depends, Header

from app.deps import get_current_store, get_current_user, get_db
from app.schemas import (
    AuthRegisterRequest,
    AuthSessionOut,
    StoreOut,
    StoreUpdateRequest,
)
from app.services import auth_service

router = APIRouter(prefix="/api/auth", tags=["Authentication & Stores"])


def _session_payload(conn: sqlite3.Connection, user: dict) -> dict:
    store = auth_service.get_user_store(conn, int(user["id"]))
    return {
        "user": user,
        "store": store,
        "needs_store_setup": store is None,
    }


@router.post("/google", response_model=AuthSessionOut)
def authenticate_google_or_firebase(
    user: dict = Depends(get_current_user),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    """Verify Firebase ID token (Google or Email/Password), upsert user, and return store membership."""
    return _session_payload(conn, user)


@router.post("/register", response_model=AuthSessionOut)
def register_user_and_store(
    payload: AuthRegisterRequest,
    user: dict = Depends(get_current_user),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    """Complete first-time registration by creating a separate isolated store for the verified user."""
    store = auth_service.create_store_for_user(conn, user, payload)
    refreshed_user = dict(
        conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    )
    return {
        "user": refreshed_user,
        "store": store,
        "needs_store_setup": False,
    }


@router.get("/me", response_model=AuthSessionOut)
def get_me(
    user: dict = Depends(get_current_user),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    """Return the authenticated user's profile and active store membership."""
    return _session_payload(conn, user)


@router.get("/store", response_model=StoreOut)
def get_my_store(store: dict = Depends(get_current_store)) -> dict:
    """Return the authenticated user's authorized store details."""
    return store


@router.put("/store", response_model=StoreOut)
def update_my_store(
    payload: StoreUpdateRequest,
    store: dict = Depends(get_current_store),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    """Update the authenticated user's store metadata."""
    return auth_service.update_store_details(conn, store, payload)


@router.post("/logout")
def logout_session(authorization: Optional[str] = Header(default=None)) -> dict:
    """Acknowledge logout and revoke Firebase refresh tokens when possible."""
    if authorization:
        parts = authorization.strip().split(" ", 1)
        if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
            try:
                claims = auth_service.verify_firebase_id_token(parts[1].strip())
                auth_service.revoke_session_tokens(claims["firebase_uid"])
            except Exception:
                pass
    return {"logged_out": True}
