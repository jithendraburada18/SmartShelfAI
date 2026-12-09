"""FastAPI dependencies."""

import sqlite3
from typing import Generator

from app.database import db_session


def get_db() -> Generator[sqlite3.Connection, None, None]:
    with db_session() as conn:
        yield conn
