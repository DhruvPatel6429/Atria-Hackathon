#!/usr/bin/env python3
"""Auto-Defense Engine for automated pool protection."""

import logging
from typing import Dict, List

from chain_actions import execute_emergency_pause
from db_models.defense_log import DefenseLog
from database import SessionLocal
from services.risk_evaluator import evaluate_pool_risk

PAUSE_THRESHOLD = 75
REDUCE_THRESHOLD = 65
BORROW_THRESHOLD = 60


def get_actions_for_risk(risk_score: float) -> List[str]:
    actions: List[str] = []
    if risk_score >= PAUSE_THRESHOLD:
        actions.append("PAUSE_POOL")
    elif risk_score >= REDUCE_THRESHOLD:
        actions.append("REDUCE_LIQUIDITY")
    if risk_score >= BORROW_THRESHOLD and "PAUSE_POOL" not in actions:
        actions.append("LIMIT_BORROWING")
    return actions


def execute_action(pool_id: str, action: str) -> Dict:
    """Execute one defense action. Returns dict with tx_hash or error."""
    try:
        if action == "PAUSE_POOL":
            result = execute_emergency_pause(pool_id)
            return {
                "action": action,
                "tx_hash": result.get("tx_hash", ""),
                "explorer_url": result.get("explorer_url", ""),
                "success": bool(result.get("success", False)),
                "error": result.get("error"),
            }
        if action in ["REDUCE_LIQUIDITY", "LIMIT_BORROWING"]:
            result = execute_emergency_pause(pool_id)
            return {
                "action": action,
                "tx_hash": result.get("tx_hash", ""),
                "explorer_url": result.get("explorer_url", ""),
                "success": bool(result.get("success", False)),
                "error": result.get("error"),
            }
        return {"action": action, "tx_hash": "", "success": False, "error": "unsupported_action"}
    except Exception as e:
        return {
            "action": action,
            "tx_hash": "",
            "success": False,
            "error": str(e),
        }


def run_defense_for_pool(pool_id: str, db) -> Dict:
    """Evaluate one pool and trigger defense actions if needed."""
    try:
        risk_data = evaluate_pool_risk(pool_id, db)
    except Exception:
        logging.exception("[AutoDefense] Risk evaluation failed for %s", pool_id)
        return {"pool_id": pool_id, "skipped": True, "reason": "eval_failed"}

    if not risk_data:
        logging.warning("[AutoDefense] Risk evaluation returned empty result for %s", pool_id)
        return {"pool_id": pool_id, "skipped": True, "reason": "eval_failed"}

    risk_score = float(risk_data["risk_score"])
    actions = get_actions_for_risk(risk_score)

    if not actions:
        return {
            "pool_id": pool_id,
            "risk_score": risk_score,
            "actions": [],
            "triggered": False,
        }

    results = [execute_action(pool_id, action) for action in actions]
    tx_hashes = [r.get("tx_hash", "") for r in results]
    success = all(r.get("success", False) for r in results)
    first_error = next((r.get("error") for r in results if not r.get("success", False)), None)

    log_row = DefenseLog(
        pool_id=pool_id,
        risk_score=risk_score,
        actions_triggered=",".join(actions),
        tx_hashes=",".join(tx_hashes),
        success=success,
        error_message=first_error,
    )
    db.add(log_row)
    db.commit()

    return {
        "pool_id": pool_id,
        "risk_score": risk_score,
        "actions": actions,
        "triggered": True,
        "results": results,
    }


def run_auto_defense_cycle() -> List[Dict]:
    """Evaluate all pools and trigger auto-defense actions where needed."""
    db = SessionLocal()
    try:
        from db_models.risk_history import RiskHistory

        pool_ids = [row[0] for row in db.query(RiskHistory.pool_id).distinct().all()]

        cycle_results: List[Dict] = []
        for pool_id in pool_ids:
            result = run_defense_for_pool(pool_id, db)
            cycle_results.append(result)
            if result.get("triggered"):
                logging.info(
                    "[AutoDefense] %s: risk=%s -> actions=%s",
                    pool_id,
                    result.get("risk_score"),
                    result.get("actions"),
                )

        return cycle_results
    finally:
        db.close()
