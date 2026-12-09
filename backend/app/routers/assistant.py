"""Module 7: Groq-powered SmartShelf AI Assistant routes."""

import sqlite3

from fastapi import APIRouter, Depends

from app.deps import get_db
from app.schemas import AssistantRequest, AssistantResponse
from app.services import groq_service

router = APIRouter(prefix="/api/assistant", tags=["AI Assistant"])


@router.post("/chat", response_model=AssistantResponse)
async def chat_with_assistant(
    payload: AssistantRequest,
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return await groq_service.ask_assistant(
        conn,
        message=payload.message,
        include_live_context=payload.include_live_context,
    )
