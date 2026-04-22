#!/usr/bin/env python3
"""Chain action helpers backed by the chain adapter."""

import logging
from typing import Dict

from chain import get_chain_adapter

logger = logging.getLogger(__name__)
adapter = get_chain_adapter()


def get_latest_on_chain_risk(protocol_id: str) -> dict:
    return adapter.get_latest_risk(protocol_id)


def trigger_emergency_pause(protocol_id: str) -> dict:
    result = adapter.pause_protocol(protocol_id)
    return {
        "success": result.status in {"PENDING", "CONFIRMED"},
        "tx_hash": result.tx_hash,
        "status": result.status,
        "explorer_url": result.explorer_url,
        "error": result.error,
        "pool_id": protocol_id,
        "ledger_sequence": result.ledger_sequence,
    }


def trigger_emergency_unpause(protocol_id: str) -> dict:
    result = adapter.unpause_protocol(protocol_id)
    return {
        "success": result.status in {"PENDING", "CONFIRMED"},
        "tx_hash": result.tx_hash,
        "status": result.status,
        "explorer_url": result.explorer_url,
        "error": result.error,
        "pool_id": protocol_id,
        "ledger_sequence": result.ledger_sequence,
    }


def verify_on_chain_submission(tx_hash: str) -> dict:
    return adapter.verify_submission(tx_hash)


def build_explorer_url(tx_hash: str) -> str:
    return adapter.build_explorer_url(tx_hash)


# Compatibility wrappers used by existing modules.
def pause_pool_on_chain(pool_id: str, risk_score: int) -> Dict:
    result = trigger_emergency_pause(pool_id)
    result["risk_score"] = risk_score
    return result


def unpause_pool_on_chain(pool_id: str) -> Dict:
    return trigger_emergency_unpause(pool_id)


def check_pool_pause_status(pool_id: str) -> Dict:
    is_paused = adapter.is_pool_paused(pool_id)
    return {
        "success": True,
        "pool_id": pool_id,
        "is_paused": is_paused,
    }


def execute_emergency_pause(pool_id: str) -> Dict:
    return pause_pool_on_chain(pool_id, 80)


def is_pool_paused_on_chain(pool_id: str) -> bool:
    return adapter.is_pool_paused(pool_id)
