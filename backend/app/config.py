"""Application configuration loaded from environment variables."""

from datetime import date, datetime
from functools import lru_cache
from pathlib import Path
from typing import List
from zoneinfo import ZoneInfo

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
IST_ZONE = ZoneInfo("Asia/Kolkata")


def ist_today() -> date:
    """Return the current calendar date in Asia/Kolkata (IST)."""
    return datetime.now(IST_ZONE).date()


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
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173"
    )

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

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
