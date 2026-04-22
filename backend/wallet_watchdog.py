#!/usr/bin/env python3
"""Wallet Watchdog service for monitored address activity simulation."""

import hashlib
import random
import re
import threading
import uuid
from datetime import datetime
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from database import WatchedWallet

WATCHED_WALLETS = [
    {
        "address": "GAF7YB5O3A3MFY2A3M6N4UE7X5VG7LS7QPKL2Y5QXXE6YAJ4JXL4ERKY",
        "label": "Mango Markets Exploiter",
        "risk_level": "CRITICAL",
        "associated_protocols": ["mango_markets", "aave_v3_mainnet"],
    },
    {
        "address": "GBRPYHIL2CI3G3R3N4Y2A7H6TQV3A3EMLNU6YI77PW66V5EEQNZF7M7M",
        "label": "Known Flash Loan Deployer",
        "risk_level": "HIGH",
        "associated_protocols": ["uniswap_v3_mainnet"],
    },
    {
        "address": "GD4B3QJ2PS4Y5ZNLZ5N3IZ52ANXH7TQYDFWL5SQ3O5XAAQ2FAIYZG2K4",
        "label": "Curve Finance Attacker",
        "risk_level": "HIGH",
        "associated_protocols": ["curve_finance"],
    },
    {
        "address": "GCSJ7L3U4H7N3PCMW6DLF6BBSYCS5S2I7V7G2B2J7S6J4S5YYE52J2I5",
        "label": "Whale Wallet - Top 10 Aave Depositor",
        "risk_level": "MEDIUM",
        "associated_protocols": ["aave_v3_mainnet"],
    },
    {
        "address": "GBWOFQCC4LJSQKOD6QEBX5Z2UEH4YLBD7QY4J6Q34P64TA4Q2NXTSK5S",
        "label": "Institutional DeFi Trader",
        "risk_level": "LOW",
        "associated_protocols": ["uniswap_v3_mainnet", "aave_v3_mainnet"],
    },
]

ACTIVITY_TYPES = [
    "LARGE_WITHDRAWAL",
    "CONTRACT_INTERACTION",
    "FUND_MOVEMENT",
    "DORMANT",
]

STELLAR_ADDRESS_RE = re.compile(r"^G[A-Z2-7]{55}$")

_SIMULATION_LOCK = threading.Lock()
_SIMULATION_EVENTS: Dict[str, List[Dict[str, Any]]] = {}

SIMULATION_TX_TYPES = [
    "WITHDRAW",
    "TRANSFER",
    "CONTRACT_CALL",
    "FLASH_LOAN",
]


def _normalize_address(address: str) -> str:
    return (address or "").strip().upper()


def validate_stellar_address(address: str) -> bool:
    return bool(STELLAR_ADDRESS_RE.match((address or "").strip().upper()))


def _risk_weights(risk_level: str) -> List[float]:
    level = (risk_level or "MEDIUM").upper()
    if level == "CRITICAL":
        return [0.46, 0.22, 0.24, 0.08]
    if level == "HIGH":
        return [0.35, 0.25, 0.24, 0.16]
    if level == "LOW":
        return [0.12, 0.30, 0.20, 0.38]
    return [0.22, 0.28, 0.20, 0.30]


def _hourly_rng(address: str) -> random.Random:
    hour_key = datetime.utcnow().strftime("%Y%m%d%H")
    seed_input = f"{_normalize_address(address)}:{hour_key}".encode("utf-8")
    seed = int(hashlib.sha256(seed_input).hexdigest()[:16], 16)
    return random.Random(seed)


def _format_amount(amount: float) -> str:
    if amount >= 1_000_000:
        return f"${amount / 1_000_000:.1f}M"
    if amount >= 1_000:
        return f"${amount / 1_000:.1f}K"
    return f"${amount:.0f}"


def _risk_base_threshold(risk_level: str) -> float:
    level = (risk_level or "MEDIUM").upper()
    if level == "CRITICAL":
        return 350_000
    if level == "HIGH":
        return 600_000
    if level == "LOW":
        return 1_800_000
    return 1_000_000


def _recent_events(address: str, window_minutes: int = 30) -> List[Dict[str, Any]]:
    cutoff = datetime.utcnow().timestamp() - (window_minutes * 60)
    with _SIMULATION_LOCK:
        events = _SIMULATION_EVENTS.get(_normalize_address(address), [])
        return [e for e in events if e.get("timestamp_epoch", 0) >= cutoff]


def _calc_anomaly(tx_type: str, amount_usd: float, burst_count: int, risk_level: str) -> Dict[str, Any]:
    threshold = _risk_base_threshold(risk_level)
    amount_factor = min(amount_usd / max(threshold, 1), 4.5)
    burst_factor = min(burst_count / 3.0, 2.0)
    tx_factor = 1.3 if tx_type == "FLASH_LOAN" else 1.0

    anomaly_score = round(min((amount_factor * 35) + (burst_factor * 25) + (tx_factor * 15), 100.0), 1)

    if tx_type == "WITHDRAW" and (amount_usd >= threshold or anomaly_score >= 70):
        activity_type = "LARGE_WITHDRAWAL"
        risk_signal = "ABRUPT_OUTFLOW"
    elif tx_type in {"TRANSFER", "FLASH_LOAN"} and (amount_usd >= threshold * 0.8 or burst_count >= 3):
        activity_type = "FUND_MOVEMENT"
        risk_signal = "RAPID_CAPITAL_ROTATION"
    elif tx_type in {"CONTRACT_CALL", "FLASH_LOAN"}:
        activity_type = "CONTRACT_INTERACTION"
        risk_signal = "NEW_CONTRACT_TOUCHPOINT"
    else:
        activity_type = "DORMANT"
        risk_signal = "NO_RECENT_MOVEMENT"

    return {
        "anomaly_score": anomaly_score,
        "activity_type": activity_type,
        "risk_signal": risk_signal,
    }


def simulate_wallet_activity(wallet: Dict[str, Any]) -> Dict[str, Any]:
    """Simulate deterministic wallet activity for the current hour."""
    address = wallet["address"]
    label = wallet["label"]
    risk_level = (wallet.get("risk_level") or "MEDIUM").upper()
    protocols = wallet.get("associated_protocols") or ["uniswap_v3_mainnet"]

    rng = _hourly_rng(address)
    activity_type = rng.choices(ACTIVITY_TYPES, weights=_risk_weights(risk_level), k=1)[0]
    associated_protocol = rng.choice(protocols)

    if activity_type == "LARGE_WITHDRAWAL":
        amount_usd = round(rng.uniform(850_000, 4_500_000), 2)
        last_activity_minutes_ago = rng.randint(1, 12)
        risk_signal = "ABRUPT_OUTFLOW"
        description = (
            f"Withdrew {_format_amount(amount_usd)} from {associated_protocol.replace('_', ' ').title()} "
            f"- unusual for this wallet's historical pattern"
        )
    elif activity_type == "FUND_MOVEMENT":
        amount_usd = round(rng.uniform(300_000, 3_000_000), 2)
        last_activity_minutes_ago = rng.randint(2, 25)
        risk_signal = "RAPID_CAPITAL_ROTATION"
        description = (
            f"Moved {_format_amount(amount_usd)} across {associated_protocol.replace('_', ' ').title()} linked pools "
            f"within minutes"
        )
    elif activity_type == "CONTRACT_INTERACTION":
        amount_usd = round(rng.uniform(20_000, 500_000), 2)
        last_activity_minutes_ago = rng.randint(5, 80)
        risk_signal = "NEW_CONTRACT_TOUCHPOINT"
        description = (
            f"Interacted with new contract paths on {associated_protocol.replace('_', ' ').title()}"
        )
    else:
        amount_usd = 0.0
        last_activity_minutes_ago = rng.randint(120, 1440)
        risk_signal = "NO_RECENT_MOVEMENT"
        description = "No unusual movement detected in the current monitoring window"

    active_threat = activity_type in {"LARGE_WITHDRAWAL", "FUND_MOVEMENT"}
    elevated_priority = active_threat and risk_level in {"CRITICAL", "HIGH"}

    return {
        "address": address,
        "label": label,
        "risk_level": risk_level,
        "associated_protocols": protocols,
        "last_activity_minutes_ago": last_activity_minutes_ago,
        "activity_type": activity_type,
        "amount_usd": amount_usd,
        "associated_protocol": associated_protocol,
        "risk_signal": risk_signal,
        "description": description,
        "active_threat": active_threat,
        "status": "ACTIVE THREAT" if active_threat else "MONITORING",
        "priority": "ELEVATED" if elevated_priority else ("HIGH" if active_threat else "NORMAL"),
        "simulation_event": None,
        "anomaly_score": 0.0,
    }


def inject_simulated_transaction(
    address: str,
    tx_type: str,
    amount_usd: float,
    protocol: str,
    actor: str = "hacker",
) -> Dict[str, Any]:
    if not validate_stellar_address(address):
        raise ValueError("Invalid Stellar address format")

    if tx_type not in SIMULATION_TX_TYPES:
        raise ValueError(f"tx_type must be one of: {', '.join(SIMULATION_TX_TYPES)}")

    if amount_usd < 0:
        raise ValueError("amount_usd must be >= 0")

    normalized = _normalize_address(address)
    now = datetime.utcnow()

    event = {
        "event_id": uuid.uuid4().hex[:12],
        "address": address,
        "tx_type": tx_type,
        "amount_usd": float(amount_usd),
        "protocol": protocol or "uniswap_v3_mainnet",
        "actor": actor or "hacker",
        "timestamp": now.isoformat() + "Z",
        "timestamp_epoch": now.timestamp(),
    }

    with _SIMULATION_LOCK:
        events = _SIMULATION_EVENTS.setdefault(normalized, [])
        events.append(event)
        # Keep only recent simulation history (last 200 per wallet)
        _SIMULATION_EVENTS[normalized] = events[-200:]

    return event


def reset_simulation_events() -> None:
    with _SIMULATION_LOCK:
        _SIMULATION_EVENTS.clear()


def _activity_from_simulation(wallet: Dict[str, Any]) -> Dict[str, Any]:
    address = wallet["address"]
    label = wallet["label"]
    risk_level = (wallet.get("risk_level") or "MEDIUM").upper()
    protocols = wallet.get("associated_protocols") or ["uniswap_v3_mainnet"]

    recent = _recent_events(address, window_minutes=120)
    if not recent:
        return simulate_wallet_activity(wallet)

    last = recent[-1]
    burst = len(_recent_events(address, window_minutes=10))
    anomaly = _calc_anomaly(
        tx_type=last["tx_type"],
        amount_usd=float(last["amount_usd"]),
        burst_count=burst,
        risk_level=risk_level,
    )

    minutes_ago = max(1, int((datetime.utcnow().timestamp() - last["timestamp_epoch"]) // 60))
    protocol = last.get("protocol") or (protocols[0] if protocols else "uniswap_v3_mainnet")

    if anomaly["activity_type"] == "LARGE_WITHDRAWAL":
        description = (
            f"[{last['actor']}] withdrew {_format_amount(last['amount_usd'])} from "
            f"{protocol.replace('_', ' ').title()} - anomaly score {anomaly['anomaly_score']}"
        )
    elif anomaly["activity_type"] == "FUND_MOVEMENT":
        description = (
            f"[{last['actor']}] moved {_format_amount(last['amount_usd'])} across "
            f"{protocol.replace('_', ' ').title()} paths - burst count {burst}"
        )
    elif anomaly["activity_type"] == "CONTRACT_INTERACTION":
        description = (
            f"[{last['actor']}] touched new contract on {protocol.replace('_', ' ').title()} "
            f"with {_format_amount(last['amount_usd'])}"
        )
    else:
        description = "No unusual movement detected in the current monitoring window"

    active_threat = anomaly["activity_type"] in {"LARGE_WITHDRAWAL", "FUND_MOVEMENT"}
    elevated_priority = active_threat and risk_level in {"CRITICAL", "HIGH"}

    return {
        "address": address,
        "label": label,
        "risk_level": risk_level,
        "associated_protocols": protocols,
        "last_activity_minutes_ago": minutes_ago,
        "activity_type": anomaly["activity_type"],
        "amount_usd": float(last["amount_usd"]),
        "associated_protocol": protocol,
        "risk_signal": anomaly["risk_signal"],
        "description": description,
        "active_threat": active_threat,
        "status": "ACTIVE THREAT" if active_threat else "MONITORING",
        "priority": "ELEVATED" if elevated_priority else ("HIGH" if active_threat else "NORMAL"),
        "simulation_event": {
            "event_id": last["event_id"],
            "tx_type": last["tx_type"],
            "actor": last["actor"],
            "timestamp": last["timestamp"],
        },
        "anomaly_score": anomaly["anomaly_score"],
    }


def ensure_default_watchlist(db: Session) -> None:
    """Seed hardcoded wallets once into SQLite."""
    existing = {
        _normalize_address(row.address)
        for row in db.query(WatchedWallet.address).all()
    }

    to_add = []
    for wallet in WATCHED_WALLETS:
        if _normalize_address(wallet["address"]) not in existing:
            to_add.append(
                WatchedWallet(
                    address=wallet["address"],
                    label=wallet["label"],
                    risk_level=wallet["risk_level"],
                    associated_protocols=wallet["associated_protocols"],
                )
            )

    if to_add:
        db.add_all(to_add)
        db.commit()


def get_watchlist_with_activity(db: Session, mode: str = "demo") -> List[Dict[str, Any]]:
    ensure_default_watchlist(db)
    rows = db.query(WatchedWallet).order_by(WatchedWallet.created_at.asc()).all()

    wallets = []
    for row in rows:
        wallet = {
            "address": row.address,
            "label": row.label,
            "risk_level": row.risk_level,
            "associated_protocols": row.associated_protocols or [],
        }
        if mode == "simulation":
            wallets.append(_activity_from_simulation(wallet))
        else:
            wallets.append(simulate_wallet_activity(wallet))

    wallets.sort(
        key=lambda w: (
            0 if w["active_threat"] else 1,
            {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}.get(w["risk_level"], 4),
            w["last_activity_minutes_ago"],
        )
    )
    return wallets


def get_recent_simulation_events(limit: int = 30) -> List[Dict[str, Any]]:
    with _SIMULATION_LOCK:
        all_events: List[Dict[str, Any]] = []
        for events in _SIMULATION_EVENTS.values():
            all_events.extend(events)

    all_events.sort(key=lambda e: e.get("timestamp_epoch", 0), reverse=True)
    return [
        {
            "event_id": e["event_id"],
            "address": e["address"],
            "tx_type": e["tx_type"],
            "amount_usd": e["amount_usd"],
            "protocol": e["protocol"],
            "actor": e["actor"],
            "timestamp": e["timestamp"],
        }
        for e in all_events[:limit]
    ]


def add_wallet_to_watchlist(db: Session, address: str, label: str) -> Dict[str, Any]:
    if not validate_stellar_address(address):
        raise ValueError("Invalid Stellar address format")

    normalized = _normalize_address(address)
    existing = db.query(WatchedWallet).filter(WatchedWallet.address.ilike(normalized)).first()
    if existing:
        raise ValueError("Wallet is already in watchlist")

    row = WatchedWallet(
        address=address,
        label=label.strip() or "Custom Watched Wallet",
        risk_level="MEDIUM",
        associated_protocols=[],
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    return {
        "id": row.id,
        "address": row.address,
        "label": row.label,
        "risk_level": row.risk_level,
        "associated_protocols": row.associated_protocols or [],
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }
