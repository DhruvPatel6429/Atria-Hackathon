from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database import get_db
from wallet_watchdog import (
    SIMULATION_TX_TYPES,
    add_wallet_to_watchlist,
    get_recent_simulation_events,
    get_watchlist_with_activity,
    inject_simulated_transaction,
    reset_simulation_events,
)

router = APIRouter()


class AddWalletRequest(BaseModel):
    address: str
    label: str


class SimulateTransactionRequest(BaseModel):
    address: str
    tx_type: str
    amount_usd: float
    protocol: str
    actor: str = "hacker"


@router.get("/wallet-watchdog")
async def get_wallet_watchdog(mode: Literal["demo", "simulation"] = "simulation", db: Session = Depends(get_db)):
    wallets = get_watchlist_with_activity(db, mode=mode)

    active_threats = [
        w for w in wallets
        if w["active_threat"]
    ]
    high_risk_activity = [
        w for w in wallets
        if w["risk_level"] in {"CRITICAL", "HIGH"} and w["active_threat"]
    ]
    alerts_today = len([w for w in wallets if w["last_activity_minutes_ago"] <= 24 * 60 and w["active_threat"]])

    top_banner = None
    if active_threats:
        top = active_threats[0]
        top_banner = (
            f"HIGH RISK ACTIVITY: {top['label']} {top['description']} - "
            f"{top['last_activity_minutes_ago']} min ago"
        )

    return {
        "wallets": wallets,
        "stats": {
            "wallets_monitored": len(wallets),
            "active_threats": len(active_threats),
            "alerts_today": alerts_today,
            "high_risk_activity": len(high_risk_activity),
            "last_scan": datetime.utcnow().isoformat() + "Z",
        },
        "top_banner": top_banner,
        "mode": mode,
        "tx_type_options": SIMULATION_TX_TYPES,
        "simulation_events": get_recent_simulation_events(limit=25) if mode == "simulation" else [],
    }


@router.post("/wallet-watchdog/add")
async def add_wallet(payload: AddWalletRequest, db: Session = Depends(get_db)):
    try:
        wallet = add_wallet_to_watchlist(db, payload.address, payload.label)
        return {
            "status": "success",
            "message": "Wallet added to watchlist",
            "wallet": wallet,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to add wallet: {e}")


@router.post("/wallet-watchdog/simulate-transaction")
async def simulate_transaction(payload: SimulateTransactionRequest):
    try:
        event = inject_simulated_transaction(
            address=payload.address,
            tx_type=payload.tx_type,
            amount_usd=payload.amount_usd,
            protocol=payload.protocol,
            actor=payload.actor,
        )
        return {
            "status": "success",
            "message": "Simulation transaction injected",
            "event": event,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to inject simulation tx: {e}")


@router.post("/wallet-watchdog/reset-simulation")
async def reset_simulation():
    try:
        reset_simulation_events()
        return {
            "status": "success",
            "message": "Simulation events cleared",
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to clear simulation events: {e}")
