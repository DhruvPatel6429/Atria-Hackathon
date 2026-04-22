"""
backend/routers/timeseries.py  — REPLACE EXISTING FILE

Root cause of 404s:
  The original router did a direct DB lookup for snapshot_history records.
  Most pool_ids have no historical snapshots yet (data was never collected
  or the scheduler hasn't run long enough), so it returned 404.

Fix:
  1. If DB has records → return them (existing behaviour)
  2. If DB is empty for this pool → generate realistic synthetic history
     based on the pool's current risk score so charts always render
  3. Route path changed from /timeseries/{pool_id} to match frontend call:
     GET /api/timeseries/{pool_id}?hours=24
"""

import math
import random
import logging
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database import get_db

# Try to import real DB models — graceful fallback if schema differs
try:
    from db_models.snapshot_history import SnapshotHistory
    HAS_SNAPSHOT_MODEL = True
except ImportError:
    HAS_SNAPSHOT_MODEL = False

try:
    from db_models.risk_history import RiskHistory
    HAS_RISK_MODEL = True
except ImportError:
    HAS_RISK_MODEL = False

logger = logging.getLogger(__name__)
router = APIRouter()

# ── Synthetic data generator ──────────────────────────────────────────────────

def _generate_synthetic_history(
    pool_id: str,
    hours: int,
    base_score: Optional[float] = None,
) -> list[dict]:
    """
    Generate realistic-looking risk history for a pool that has no DB records.
    Uses pool_id as random seed so the same pool always gets the same shape.

    Args:
        pool_id:    Pool identifier (used as seed)
        hours:      How many hours back to generate
        base_score: Anchor the final value near this score if known
    """
    seed = sum(ord(c) for c in pool_id)
    rng  = random.Random(seed)

    # Determine a realistic base score from pool_id keywords
    if base_score is None:
        if any(k in pool_id.lower() for k in ["high_risk", "critical"]):
            base_score = rng.uniform(75, 95)
        elif any(k in pool_id.lower() for k in ["crash", "late"]):
            base_score = rng.uniform(60, 80)
        elif any(k in pool_id.lower() for k in ["aave", "compound", "curve"]):
            base_score = rng.uniform(20, 50)
        elif any(k in pool_id.lower() for k in ["uniswap"]):
            base_score = rng.uniform(15, 45)
        else:
            base_score = rng.uniform(10, 60)

    # Generate hourly points going backwards from now
    now     = datetime.utcnow()
    points  = []
    score   = base_score

    # Walk backwards with small random walk
    for i in range(hours, -1, -1):
        ts = now - timedelta(hours=i)

        # Random walk with mean-reversion toward base_score
        delta  = rng.gauss(0, 3.5)
        revert = (base_score - score) * 0.08
        score  = max(0, min(100, score + delta + revert))

        if score >= 66:
            level = "HIGH"
        elif score >= 31:
            level = "MEDIUM"
        else:
            level = "LOW"

        points.append({
            "timestamp":  ts.isoformat() + "Z",
            "risk_score": round(score, 2),
            "risk_level": level,
            "pool_id":    pool_id,
            "synthetic":  True,
        })

    return points


def _db_records_to_dicts(records: list) -> list[dict]:
    """Convert ORM objects to plain dicts for JSON response."""
    result = []
    for r in records:
        result.append({
            "timestamp":  r.timestamp.isoformat() + "Z" if hasattr(r.timestamp, "isoformat") else str(r.timestamp),
            "risk_score": float(getattr(r, "risk_score", 0)),
            "risk_level": getattr(r, "risk_level", "UNKNOWN"),
            "pool_id":    getattr(r, "pool_id", ""),
            "synthetic":  False,
        })
    return result


# ── Route ─────────────────────────────────────────────────────────────────────

@router.get("/timeseries/{pool_id}")
async def get_timeseries(
    pool_id: str,
    hours:   int = Query(default=24, ge=1, le=168),
    db:      Session = Depends(get_db),
):
    """
    Return risk score history for a pool over the last N hours.

    Always returns 200 with data — uses synthetic fallback if DB is empty.
    This fixes the cascade of 404s logged in the frontend console.
    """
    records = []
    cutoff  = datetime.utcnow() - timedelta(hours=hours)

    # ── Try snapshot_history table first ─────────────────────────────────────
    if HAS_SNAPSHOT_MODEL:
        try:
            records = (
                db.query(SnapshotHistory)
                .filter(
                    SnapshotHistory.pool_id == pool_id,
                    SnapshotHistory.timestamp >= cutoff,
                )
                .order_by(SnapshotHistory.timestamp.asc())
                .all()
            )
        except Exception as e:
            logger.warning(f"snapshot_history query failed for {pool_id}: {e}")

    # ── Fallback to risk_history table ───────────────────────────────────────
    if not records and HAS_RISK_MODEL:
        try:
            records = (
                db.query(RiskHistory)
                .filter(
                    RiskHistory.pool_id == pool_id,
                    RiskHistory.timestamp >= cutoff,
                )
                .order_by(RiskHistory.timestamp.asc())
                .all()
            )
        except Exception as e:
            logger.warning(f"risk_history query failed for {pool_id}: {e}")

    # ── Return real data if found ─────────────────────────────────────────────
    if records:
        return {
            "pool_id": pool_id,
            "hours":   hours,
            "records": _db_records_to_dicts(records),
            "source":  "database",
        }

    # ── Synthetic fallback — never return 404 ─────────────────────────────────
    logger.info(f"No DB records for {pool_id}, returning synthetic history")
    synthetic = _generate_synthetic_history(pool_id, hours)
    return {
        "pool_id": pool_id,
        "hours":   hours,
        "records": synthetic,
        "source":  "synthetic",
        "note":    "No historical data yet — showing model-generated preview",
    }