"""Authentication & multi-store account service using Firebase Admin SDK."""

import base64
import json
from pathlib import Path
import sqlite3
import threading
from typing import Any, Dict, Optional

from fastapi import HTTPException, status
import firebase_admin
from firebase_admin import auth as fb_auth, credentials

from app.config import get_settings
from app.schemas import AuthRegisterRequest, StoreUpdateRequest

_firebase_lock = threading.Lock()


def is_firebase_configured() -> bool:
    settings = get_settings()
    return bool(
        settings.firebase_service_account_json.strip()
        or settings.firebase_project_id.strip()
    )


def _parse_service_account(raw: str) -> Dict[str, Any]:
    text = raw.strip()
    if text.startswith("{"):
        return json.loads(text)
    path = Path(text)
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    decoded = base64.b64decode(text).decode("utf-8")
    return json.loads(decoded)


def get_firebase_app() -> firebase_admin.App:
    """Initialize and return the singleton Firebase Admin app using backend env config."""
    with _firebase_lock:
        try:
            return firebase_admin.get_app()
        except ValueError:
            pass

        settings = get_settings()
        sa_raw = settings.firebase_service_account_json.strip()
        project_id = settings.firebase_project_id.strip()

        if sa_raw:
            try:
                info = _parse_service_account(sa_raw)
                cred = credentials.Certificate(info)
                opts = {"projectId": project_id} if project_id else None
                return firebase_admin.initialize_app(cred, options=opts)
            except Exception as exc:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Firebase Admin credentials configuration error.",
                ) from exc

        if project_id:
            return firebase_admin.initialize_app(options={"projectId": project_id})

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase authentication is not configured on the backend.",
        )


def verify_firebase_id_token(id_token: str) -> Dict[str, Any]:
    """Verify a Firebase ID token and return normalized identity claims."""
    if not id_token or not id_token.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    fb_app = get_firebase_app()
    try:
        decoded = fb_auth.verify_id_token(id_token.strip(), app=fb_app)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    uid = str(decoded.get("uid") or decoded.get("sub") or "").strip()
    email = str(decoded.get("email") or "").strip()
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing verified user identity.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return {
        "firebase_uid": uid,
        "email": email or f"{uid}@firebase.local",
        "full_name": str(decoded.get("name") or "").strip(),
        "photo_url": str(decoded.get("picture") or "").strip(),
    }


def upsert_user_from_claims(conn: sqlite3.Connection, claims: Dict[str, Any]) -> Dict[str, Any]:
    """Find or create a user strictly keyed by verified Firebase UID."""
    uid = claims["firebase_uid"]
    row = conn.execute("SELECT * FROM users WHERE firebase_uid = ?", (uid,)).fetchone()
    if row:
        user = dict(row)
        next_email = claims.get("email") or user["email"]
        next_name = user["full_name"] or claims.get("full_name", "")
        next_photo = claims.get("photo_url") or user["photo_url"]
        if (
            next_email != user["email"]
            or next_name != user["full_name"]
            or next_photo != user["photo_url"]
        ):
            conn.execute(
                """
                UPDATE users
                SET email = ?, full_name = ?, photo_url = ?, updated_at = datetime('now')
                WHERE id = ?
                """,
                (next_email, next_name, next_photo, user["id"]),
            )
            conn.commit()
            user = dict(conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return user

    cur = conn.execute(
        """
        INSERT INTO users (firebase_uid, email, full_name, photo_url)
        VALUES (?, ?, ?, ?)
        """,
        (
            uid,
            claims.get("email") or f"{uid}@firebase.local",
            claims.get("full_name") or "",
            claims.get("photo_url") or "",
        ),
    )
    conn.commit()
    return dict(conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone())


def get_user_store(conn: sqlite3.Connection, user_id: int) -> Optional[Dict[str, Any]]:
    """Return the authenticated user's authorized store and membership role."""
    row = conn.execute(
        """
        SELECT
            s.id,
            s.store_name,
            s.address,
            s.contact_number,
            s.owner_user_id,
            s.is_default,
            s.created_at,
            sm.role
        FROM store_members sm
        JOIN stores s ON s.id = sm.store_id
        WHERE sm.user_id = ?
        ORDER BY sm.id ASC
        LIMIT 1
        """,
        (user_id,),
    ).fetchone()
    if not row:
        return None
    d = dict(row)
    d["is_default"] = bool(d["is_default"])
    return d


def create_store_for_user(
    conn: sqlite3.Connection,
    user: Dict[str, Any],
    payload: AuthRegisterRequest,
) -> Dict[str, Any]:
    """Create a separate store account for a newly registered user (one store per owner signup)."""
    existing = get_user_store(conn, int(user["id"]))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Account already has an active store.",
        )

    if payload.full_name.strip():
        conn.execute(
            "UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?",
            (payload.full_name.strip(), user["id"]),
        )

    cur = conn.execute(
        """
        INSERT INTO stores (store_name, address, contact_number, owner_user_id, is_default)
        VALUES (?, ?, ?, ?, 0)
        """,
        (
            payload.store_name.strip(),
            payload.address.strip(),
            payload.contact_number.strip(),
            user["id"],
        ),
    )
    store_id = int(cur.lastrowid)
    conn.execute(
        """
        INSERT INTO store_members (store_id, user_id, role)
        VALUES (?, ?, 'owner')
        """,
        (store_id, user["id"]),
    )
    conn.commit()
    store = get_user_store(conn, int(user["id"]))
    assert store is not None
    return store


def update_store_details(
    conn: sqlite3.Connection,
    store: Dict[str, Any],
    payload: StoreUpdateRequest,
) -> Dict[str, Any]:
    """Update authenticated user's store metadata (owner/manager only)."""
    if store.get("role") not in ("owner", "manager"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only store owners or managers can update store details.",
        )

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        return store

    for col in ("store_name", "address", "contact_number"):
        if col in updates and updates[col] is not None:
            updates[col] = updates[col].strip()

    set_clauses = [f"{col} = ?" for col in updates.keys()]
    set_clauses.append("updated_at = datetime('now')")
    values = list(updates.values()) + [store["id"]]
    conn.execute(
        f"UPDATE stores SET {', '.join(set_clauses)} WHERE id = ?",
        values,
    )
    conn.commit()
    updated = get_user_store(conn, int(store["owner_user_id"]))
    return updated or store


def revoke_session_tokens(firebase_uid: str) -> None:
    """Best-effort revocation of Firebase refresh tokens on explicit logout."""
    try:
        settings = get_settings()
        if not settings.firebase_service_account_json.strip():
            return
        fb_app = get_firebase_app()
        fb_auth.revoke_refresh_tokens(firebase_uid, app=fb_app)
    except Exception:
        # Never block logout if revocation fails or cert-only mode is active
        return
