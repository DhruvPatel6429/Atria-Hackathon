#!/usr/bin/env python3
"""Agent router for Gemini-powered autonomous monitoring."""

import asyncio
import json
import logging
import os
from datetime import datetime
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from agent.risk_guardian import AgentConfigError, run_agent_cycle, validate_gemini_access
from database import SessionLocal, get_db
from db_models.agent_log import AgentCycleLog

router = APIRouter(prefix="/api/agent", tags=["agent"])

_session_queues: dict[str, asyncio.Queue] = {}


def _row_to_dict(row: AgentCycleLog) -> dict:
    return {
        "session_id": row.session_id,
        "started_at": row.started_at.isoformat() if row.started_at else None,
        "completed_at": row.completed_at.isoformat() if row.completed_at else None,
        "status": row.status,
        "final_summary": row.final_summary,
        "iterations": row.iterations,
        "total_tokens_used": row.total_tokens_used,
        "actions_taken": json.loads(row.actions_taken or "[]"),
        "pools_investigated": json.loads(row.pools_investigated or "[]"),
    }


@router.post("/run")
async def run_agent(db: Session = Depends(get_db)):
    if not (os.getenv("GEMINI_API_KEY") or "").strip():
        raise HTTPException(status_code=400, detail="GEMINI_API_KEY not configured in backend/.env")

    try:
        validate_gemini_access()
    except AgentConfigError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    session_id = str(uuid4())
    _session_queues[session_id] = asyncio.Queue()

    row = AgentCycleLog(
        session_id=session_id,
        started_at=datetime.utcnow(),
        status="running",
        actions_taken="[]",
        pools_investigated="[]",
        iterations=0,
        total_tokens_used=0,
    )
    db.add(row)
    db.commit()

    async def run_task():
        task_db = SessionLocal()
        try:
            await run_agent_cycle(session_id, _session_queues[session_id], task_db)
        except Exception as exc:
            logging.error("[Agent] Cycle %s failed: %s", session_id, exc)
            failed_row = task_db.query(AgentCycleLog).filter(AgentCycleLog.session_id == session_id).first()
            if failed_row:
                failed_row.status = "failed"
                failed_row.completed_at = datetime.utcnow()
                task_db.commit()
            await _session_queues[session_id].put("__DONE__")
        finally:
            task_db.close()

    asyncio.create_task(run_task())

    return {"session_id": session_id, "status": "started"}


@router.get("/stream/{session_id}")
async def stream_agent_events(session_id: str):
    async def event_generator():
        queue = _session_queues.get(session_id)
        if not queue:
            yield f'data: {json.dumps({"type": "error", "message": "session not found"})}\n\n'
            return

        try:
            while True:
                item = await asyncio.wait_for(queue.get(), timeout=120)
                if item == "__DONE__":
                    yield f'data: {json.dumps({"type": "done"})}\n\n'
                    _session_queues.pop(session_id, None)
                    break
                yield f"data: {item}\n\n"
        except asyncio.TimeoutError:
            yield f'data: {json.dumps({"type": "error", "message": "stream timeout"})}\n\n'

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/history")
def get_agent_history(limit: int = Query(default=20, ge=1, le=100), db: Session = Depends(get_db)):
    rows = db.query(AgentCycleLog).order_by(AgentCycleLog.started_at.desc()).limit(limit).all()
    return [_row_to_dict(row) for row in rows]


@router.get("/history/{session_id}")
def get_agent_history_item(session_id: str, db: Session = Depends(get_db)):
    row = db.query(AgentCycleLog).filter(AgentCycleLog.session_id == session_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="session not found")
    return _row_to_dict(row)
