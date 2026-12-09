"""Application configuration loaded from environment variables."""

from datetime import date, datetime
from functools import lru_cache
import json
from pathlib import Path
import re
from typing import List
from zoneinfo import ZoneInfo

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
IST_ZONE = ZoneInfo("Asia/Kolkata")

PRODUCTION_VERCEL_ORIGIN = "https://smart-shelf-ai-ruddy.vercel.app"
PREVIEW_VERCEL_ORIGIN = "https://smart-shelf-66fzxh3i4-qwer-2ccd.vercel.app"
VERCEL_ORIGINS = (PRODUCTION_VERCEL_ORIGIN, PREVIEW_VERCEL_ORIGIN)
DEFAULT_LOCAL_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
)


def ist_today() -> date:
    """Return the current calendar date in Asia/Kolkata (IST)."""
    return datetime.now(IST_ZONE).date()


def parse_cors_origins(raw: str) -> List[str]:
    """Parse CORS_ORIGINS cleanly from comma/newline-separated or JSON-array strings.

    Normalizes whitespace, surrounding quotes, and trailing slashes, excludes wildcard
    '*' (unsafe when allow_credentials=True), and guarantees the Vercel production
    origin is always allowed.
    """
    text = (raw or "").strip()
    candidates: List[str] = []

    if text.startswith("[") and text.endswith("]"):
        try:
            parsed = json.loads(text)
            if isinstance(parsed, list):
                candidates = [str(item) for item in parsed]
        except Exception:
            candidates = re.split(r"[,;\s]+", text.strip("[]"))
    elif text:
        candidates = re.split(r"[,;\r\n]+", text)

    cleaned: List[str] = []
    seen = set()

    def _add(origin: str) -> None:
        normalized = origin.strip().strip("\"'").rstrip("/")
        if not normalized or normalized == "*":
            return
        if normalized not in seen:
            seen.add(normalized)
            cleaned.append(normalized)

    for item in candidates:
        _add(item)

    if not cleaned:
        for local_origin in DEFAULT_LOCAL_ORIGINS:
            _add(local_origin)

    # Always ensure the production and preview Vercel frontend origins are permitted
    for vercel_origin in VERCEL_ORIGINS:
        _add(vercel_origin)
    return cleaned


class Settings(BaseSettings):
    """Centralized backend settings. Secrets are only read from env."""

    app_name: str = "SmartShelf AI API (Vijayawada Edition)"
    app_version: str = "1.1.0"
    environment: str = "development"
    region: str = "Vijayawada, Andhra Pradesh, India"
    timezone: str = "Asia/Kolkata"
    currency_code: str = "INR"
    currency_symbol: str = "₹"

    database_path: str = "./data/smartshelf.db"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    hf_embedding_model: str = "sentence-transformers/all-MiniLM-L6-v2"
    firebase_project_id: str = ""
    firebase_service_account_json: str = ""
    cors_origins: str = ",".join((*DEFAULT_LOCAL_ORIGINS, *VERCEL_ORIGINS))

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return parse_cors_origins(self.cors_origins)

    @property
    def resolved_db_path(self) -> Path:
        path = Path(self.database_path)
        if not path.is_absolute():
            path = BACKEND_DIR / path
        path.parent.mkdir(parents=True, exist_ok=True)
        return path


@lru_cache
def get_settings() -> Settings:
    return Settings()
