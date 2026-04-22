#!/usr/bin/env python3
"""Defense router for Auto-Defense Engine APIs."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from auto_defense import run_defense_for_pool
from database import get_db
from db_models.defense_log import DefenseLog
from scheduler import _global_scheduler as scheduler

router = APIRouter(prefix="/api/defense", tags=["defense"])


def _log_to_dict(log: DefenseLog) -> dict:
    return {
        "id": log.id,
        "pool_id": log.pool_id,
        "risk_score": log.risk_score,
        "actions": [a for a in (log.actions_triggered or "").split(",") if a],
        "tx_hashes": [t for t in (log.tx_hashes or "").split(",") if t],
        "triggered_at": log.triggered_at.isoformat() if log.triggered_at else None,
        "success": log.success,
        "error_message": log.error_message,
    }


@router.get("/status")
def get_defense_status(db: Session = Depends(get_db)):
    _ = scheduler
    last_cycle = db.query(func.max(DefenseLog.triggered_at)).scalar()
    total_actions = db.query(DefenseLog).count()
    recent_rows = (
        db.query(DefenseLog)
        .order_by(DefenseLog.triggered_at.desc())
        .limit(10)
        .all()
    )

    return {
        "enabled": True,
        "check_interval_minutes": 5,
        "last_cycle": last_cycle.isoformat() if last_cycle else None,
        "total_actions_triggered": total_actions,
        "recent_actions": [_log_to_dict(row) for row in recent_rows],
    }


@router.get("/log")
def get_defense_log(
    pool_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
):
    query = db.query(DefenseLog)
    if pool_id:
        query = query.filter(DefenseLog.pool_id == pool_id)

    rows = query.order_by(DefenseLog.triggered_at.desc()).limit(limit).all()
    return [_log_to_dict(row) for row in rows]


@router.post("/trigger/{pool_id}")
def trigger_defense_for_pool(pool_id: str, db: Session = Depends(get_db)):
    return run_defense_for_pool(pool_id, db)
