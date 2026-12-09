"""Pytest fixtures providing an isolated SQLite3 database and mocked Firebase auth per test."""

from pathlib import Path
from typing import Any, Dict

from fastapi import HTTPException, status
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.database import init_db
from app.main import create_app
from app.services import auth_service

MOCK_FIREBASE_TOKENS: Dict[str, Dict[str, Any]] = {
    "test-token-demo": {
        "firebase_uid": "system-demo-owner",
        "email": "demo@smartshelf.local",
        "full_name": "Demo Store Owner",
        "photo_url": "",
    },
    "test-token-user-a": {
        "firebase_uid": "uid-store-a",
        "email": "user1@gmail.com",
        "full_name": "Owner A",
        "photo_url": "",
    },
    "test-token-user-b": {
        "firebase_uid": "uid-store-b",
        "email": "user2@gmail.com",
        "full_name": "Owner B",
        "photo_url": "",
    },
    "test-token-google-new": {
        "firebase_uid": "uid-google-new",
        "email": "newshop@gmail.com",
        "full_name": "New Shop Owner",
        "photo_url": "https://example.com/avatar.png",
    },
}


def _mock_verify_token(id_token: str) -> Dict[str, Any]:
    token = (id_token or "").strip()
    if token in MOCK_FIREBASE_TOKENS:
        return dict(MOCK_FIREBASE_TOKENS[token])
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication token.",
        headers={"WWW-Authenticate": "Bearer"},
    )


@pytest.fixture()
def test_db_path(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    db_file = tmp_path / "test_smartshelf.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "smartshelf-test")
    monkeypatch.setattr(auth_service, "verify_firebase_id_token", _mock_verify_token)
    monkeypatch.setattr(auth_service, "revoke_session_tokens", lambda _uid: None)
    get_settings.cache_clear()
    init_db(db_path=db_file, seed=True)
    return db_file


@pytest.fixture()
def unauth_client(test_db_path: Path) -> TestClient:
    app = create_app()
    with TestClient(app) as raw_client:
        yield raw_client
    get_settings.cache_clear()


@pytest.fixture()
def client(test_db_path: Path) -> TestClient:
    app = create_app()
    with TestClient(app) as test_client:
        test_client.headers.update({"Authorization": "Bearer test-token-demo"})
        yield test_client
    get_settings.cache_clear()
