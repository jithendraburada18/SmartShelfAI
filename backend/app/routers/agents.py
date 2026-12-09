"""Module 8: Agentic AI Workflows routes."""

import sqlite3

from fastapi import APIRouter, Depends, Query

from app.deps import get_current_store_id, get_db
from app.schemas import AgentWorkflowRequest
from app.services import agent_service

router = APIRouter(prefix="/api/agents", tags=["Agentic Workflows"])


@router.get("/runs")
def list_agent_runs(
    limit: int = Query(default=20, gt=0, le=100),
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> list:
    return agent_service.list_agent_runs(conn, store_id=store_id, limit=limit)


@router.post("/run")
def execute_agent_workflow(
    payload: AgentWorkflowRequest,
    store_id: int = Depends(get_current_store_id),
    conn: sqlite3.Connection = Depends(get_db),
) -> dict:
    return agent_service.run_agentic_workflow(
        conn,
        store_id=store_id,
        workflow=payload.workflow,
        threshold_days=payload.threshold_days,
        auto_create_alerts=payload.auto_create_alerts,
    )
