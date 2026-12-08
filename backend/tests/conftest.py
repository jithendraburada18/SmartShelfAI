"""Pytest fixtures providing an isolated SQLite3 database per test."""

from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.database import init_db
from app.main import create_app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "test_smartshelf.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    monkeypatch.setenv("GROQ_API_KEY", "")
    get_settings.cache_clear()

    init_db(db_path=db_file, seed=True)
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client

    get_settings.cache_clear()
