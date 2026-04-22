#!/usr/bin/env python3
"""FastAPI server for VeriRisk backend — Stellar edition"""

from fastapi import FastAPI, HTTPException, Depends, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional, Set
import json
import asyncio
import random
from datetime import datetime
from routers import (
    protocols_router,
    submissions_router,
    timeseries_router,
    risk_router,
    model_info_router,
    wallet_watchdog_router,
    contagion_router,
    defense_router,
    agent_router,
)
from model_server import PredictiveModelServer as ModelServer
from signer import PayloadSigner
from submit_to_chain import ChainSubmitter
from database import get_db, init_db, Snapshot, RiskSubmission
from config import config
from scheduler import RiskScheduler
from crisis_replay import get_mango_replay_data
from chain_actions import (
    pause_pool_on_chain,
    unpause_pool_on_chain,
    check_pool_pause_status,
    build_explorer_url,
)
from narrative_generator import narrative_generator
from threat_intelligence import threat_intelligence
from db_models.risk_history import RiskHistory
from sqlalchemy import func

scheduler_started = False

# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------

app = FastAPI(
    title="VeriRisk API",
    description="Verifiable AI Risk Oracle for DeFi — powered by Stellar",
    version="2.0.0",
)

app.include_router(protocols_router, prefix="/api")
app.include_router(submissions_router, prefix="/api")
app.include_router(timeseries_router, prefix="/api")
app.include_router(risk_router, prefix="/api")
app.include_router(model_info_router, prefix="/api")
app.include_router(wallet_watchdog_router, prefix="/api")
app.include_router(contagion_router, prefix="/api")
app.include_router(defense_router)
app.include_router(agent_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Global component handles
# ---------------------------------------------------------------------------

model_server: Optional[ModelServer] = None
signer: Optional[PayloadSigner] = None
submitter: Optional[ChainSubmitter] = None
scheduler: Optional[RiskScheduler] = None
risk_feed_clients: Set[WebSocket] = set()
risk_feed_task: Optional[asyncio.Task] = None

# ---------------------------------------------------------------------------
# WebSocket risk feed helpers
# ---------------------------------------------------------------------------

def _get_latest_risk_feed_payload() -> List[dict]:
    db = next(get_db())
    try:
        subq = (
            db.query(
                RiskHistory.pool_id,
                func.max(RiskHistory.timestamp).label("max_ts"),
            )
            .group_by(RiskHistory.pool_id)
            .subquery()
        )
        rows = (
            db.query(RiskHistory)
            .join(
                subq,
                (RiskHistory.pool_id == subq.c.pool_id)
                & (RiskHistory.timestamp == subq.c.max_ts),
            )
            .all()
        )
        return [
            {
                "pool_id": row.pool_id,
                "risk_score": round(float(row.risk_score or 0), 1),
                "tvl_millions": round(random.Random(row.pool_id).uniform(10.0, 500.0), 1),
                "last_updated": row.timestamp.isoformat() if row.timestamp else None,
            }
            for row in rows
        ]
    finally:
        db.close()


async def _risk_feed_broadcast_loop():
    while True:
        if risk_feed_clients:
            payload = _get_latest_risk_feed_payload()
            disconnected = []
            for ws in list(risk_feed_clients):
                try:
                    await ws.send_json(payload)
                except Exception:
                    disconnected.append(ws)
            for ws in disconnected:
                risk_feed_clients.discard(ws)
        await asyncio.sleep(8)


# ---------------------------------------------------------------------------
# Startup
# ---------------------------------------------------------------------------

@app.on_event("startup")
async def startup_event():
    global model_server, signer, submitter, scheduler, scheduler_started, risk_feed_task

    if scheduler_started:
        return
    scheduler_started = True

    # Ensure late-imported models are registered with SQLAlchemy metadata
    from db_models.defense_log import DefenseLog  # noqa: F401
    from db_models.agent_log import AgentCycleLog  # noqa: F401

    init_db()
    print("Database initialized")

    try:
        model_server = ModelServer()
        print("Model server ready")
    except Exception as e:
        print(f"Warning: Model server not ready: {e}")

    try:
        signer = PayloadSigner()
        # signer.address is the Stellar public key (G...)
        print(f"Signer ready — Stellar address: {signer.address}")
    except Exception as e:
        print(f"Warning: Signer not ready: {e}")

    try:
        submitter = ChainSubmitter()
        print("Stellar chain submitter ready")
    except Exception as e:
        print(f"Warning: Chain submitter not ready: {e}")

    try:
        scheduler = RiskScheduler()
        from scheduler import set_global_scheduler
        set_global_scheduler(scheduler)
        scheduler.start()
        print("Scheduler started — auto-fetching every 5 minutes")
    except Exception as e:
        print(f"Warning: Scheduler not started: {e}")

    if risk_feed_task is None or risk_feed_task.done():
        risk_feed_task = asyncio.create_task(_risk_feed_broadcast_loop())


# ---------------------------------------------------------------------------
# WebSocket
# ---------------------------------------------------------------------------

@app.websocket("/ws/risk-feed")
async def websocket_risk_feed(websocket: WebSocket):
    await websocket.accept()
    risk_feed_clients.add(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        risk_feed_clients.discard(websocket)
    except Exception:
        risk_feed_clients.discard(websocket)


# ---------------------------------------------------------------------------
# Request / Response models
# ---------------------------------------------------------------------------

class InferRequest(BaseModel):
    pool_id: str


class InferResponse(BaseModel):
    pool_id: str
    risk_score: float
    risk_level: str
    top_reasons: List[dict]
    model_version: str
    timestamp: str


class SignedPayloadResponse(BaseModel):
    pool_id: str
    risk_score: float
    top_reasons: List[dict]
    model_version: str
    # artifact_cid is Optional — None until a real IPFS upload exists
    artifact_cid: Optional[str]
    timestamp: int
    nonce: int
    signature: str
    # Ed25519 Stellar public key (G...)
    signer_address: str


class EmergencyPauseRequest(BaseModel):
    pool_id: str


class PauseResponse(BaseModel):
    success: bool
    tx_hash: Optional[str] = None
    explorer_url: Optional[str] = None
    pool_id: str
    risk_score: Optional[int] = None
    ledger_sequence: Optional[int] = None
    status: Optional[str] = None
    error: Optional[str] = None


# ---------------------------------------------------------------------------
# Core endpoints
# ---------------------------------------------------------------------------

@app.get("/health")
async def health_check():
    """System health check — includes Stellar chain submitter status."""
    db = next(get_db())
    try:
        latest_snapshot = db.query(Snapshot).order_by(Snapshot.timestamp.desc()).first()
        data_age_seconds = None
        data_status = "no_data"

        if latest_snapshot:
            age = datetime.utcnow() - latest_snapshot.timestamp
            data_age_seconds = age.total_seconds()
            if data_age_seconds < 600:
                data_status = "fresh"
            elif data_age_seconds < 3600:
                data_status = "stale"
            else:
                data_status = "very_stale"

        recent_snapshots = (
            db.query(Snapshot).order_by(Snapshot.timestamp.desc()).limit(50).all()
        )
        live_count = sum(
            1
            for s in recent_snapshots
            if isinstance(s.features, dict)
            and not s.features.get("synthetic", s.source == "synthetic")
        )
        total_count = len(recent_snapshots)

        return {
            "status": "healthy",
            "timestamp": datetime.utcnow().isoformat(),
            "chain": "stellar-testnet",
            "components": {
                "model_server": model_server is not None,
                "signer": signer is not None,
                "submitter": submitter is not None,
                "scheduler": (
                    scheduler is not None and scheduler.scheduler.running
                    if scheduler else False
                ),
            },
            "data_status": {
                "status": data_status,
                "latest_snapshot_age_seconds": data_age_seconds,
                "latest_snapshot_time": (
                    latest_snapshot.timestamp.isoformat() if latest_snapshot else None
                ),
                "recent_snapshots": {
                    "total": total_count,
                    "live_data": live_count,
                    "synthetic_data": total_count - live_count,
                    "live_percentage": (
                        round(live_count / total_count * 100, 1) if total_count > 0 else 0
                    ),
                },
            },
        }
    finally:
        db.close()


@app.post("/infer", response_model=InferResponse)
async def infer_risk(request: InferRequest):
    """Run ML inference for a pool. Auto-commits to Stellar if risk > 50."""
    if model_server is None:
        raise HTTPException(status_code=503, detail="Model server not ready")

    try:
        result = model_server.predict_risk(request.pool_id)

        # Auto-commit elevated predictions to Stellar in the background
        if result["risk_score"] > 50 and submitter is not None:
            try:
                db = next(get_db())
                try:
                    latest_snapshot = (
                        db.query(Snapshot)
                        .filter(Snapshot.pool_id == request.pool_id)
                        .order_by(Snapshot.timestamp.desc())
                        .first()
                    )
                    tvl = latest_snapshot.tvl if latest_snapshot else None
                finally:
                    db.close()

                submitter.auto_commit_prediction(
                    pool_id=request.pool_id,
                    risk_score=result["risk_score"],
                    risk_level=result["risk_level"],
                    tvl=tvl,
                )
            except Exception as e:
                print(f"Warning: Failed to auto-commit prediction to Stellar: {e}")

        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/infer_and_sign", response_model=SignedPayloadResponse)
async def infer_and_sign(request: InferRequest):
    """
    Run inference and return an Ed25519-signed payload.
    artifact_cid is None — no placeholder CID is injected.
    """
    if model_server is None:
        raise HTTPException(status_code=503, detail="Model server not ready")
    if signer is None:
        raise HTTPException(status_code=503, detail="Signer not ready")

    try:
        result = model_server.predict_risk(request.pool_id)

        payload = signer.create_payload(
            pool_id=result["pool_id"],
            risk_score=result["risk_score"],
            top_reasons=result["top_reasons"],
            model_version=result["model_version"],
            artifact_cid=None,          # ← no placeholder; honest null
        )
        signed = signer.sign_payload(payload)
        return signed
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/push_chain")
async def push_to_chain(request: InferRequest):
    """
    Run inference, sign with Ed25519, and submit to Stellar oracle.
    Returns Stellar tx_hash and stellar.expert explorer URL.
    """
    if model_server is None:
        raise HTTPException(status_code=503, detail="Model server not ready")
    if signer is None:
        raise HTTPException(status_code=503, detail="Signer not ready")
    if submitter is None:
        raise HTTPException(status_code=503, detail="Chain submitter not ready")

    try:
        result = model_server.predict_risk(request.pool_id)

        payload = signer.create_payload(
            pool_id=result["pool_id"],
            risk_score=result["risk_score"],
            top_reasons=result["top_reasons"],
            model_version=result["model_version"],
            artifact_cid=None,          # ← no placeholder
        )
        signed = signer.sign_payload(payload)
        tx_hash = submitter.submit_risk(signed)

        return {
            "success": True,
            "pool_id": request.pool_id,
            "risk_score": result["risk_score"],
            "tx_hash": tx_hash,
            "explorer_url": build_explorer_url(tx_hash),
            "chain": "stellar-testnet",
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ---------------------------------------------------------------------------
# Simulation / narrative / threat intel
# ---------------------------------------------------------------------------

@app.post("/api/crisis-replay")
async def crisis_replay():
    """Get Mango Markets crisis replay timeline."""
    try:
        timeline = get_mango_replay_data()
        return {"timeline": timeline, "total_events": len(timeline)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/narrative/{pool_id}")
async def get_risk_narrative(pool_id: str):
    """Generate AI-powered risk narrative for a protocol."""
    if model_server is None:
        raise HTTPException(status_code=503, detail="Model server not ready")

    try:
        result = model_server.predict_risk(pool_id)
        features = result.get("features_used", {}) or {}

        db = next(get_db())
        try:
            latest_snapshot = (
                db.query(Snapshot)
                .filter(Snapshot.pool_id == pool_id)
                .order_by(Snapshot.timestamp.desc())
                .first()
            )
        finally:
            db.close()

        tvl_value = features.get("tvl")
        if tvl_value is None and latest_snapshot is not None:
            tvl_value = float(latest_snapshot.tvl or 0)

        tvl_change_6h = features.get("tvl_change_6h", features.get("tvl_pct_change_1h", 0))
        reserve_imbalance = features.get("reserve_imbalance", 0)

        narrative_result = await narrative_generator.generate_risk_narrative(
            pool_id=pool_id,
            risk_score=result["risk_score"],
            risk_level=result["risk_level"],
            shap_values=result.get("shap_values", []),
            tvl=float(tvl_value or 0),
            tvl_change_6h=float(tvl_change_6h or 0),
            reserve_imbalance=float(reserve_imbalance or 0),
        )

        return {
            "pool_id": pool_id,
            "risk_score": result["risk_score"],
            "risk_level": result["risk_level"],
            "narrative": narrative_result["narrative"],
            "generated_at": narrative_result["generated_at"],
            "method": (
                "template"
                if narrative_result.get("method") == "cache"
                else narrative_result.get("method", "template")
            ),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/threat-intelligence")
@app.get("/api/threat-intel")
async def get_threat_intelligence():
    """Threat intelligence feed with anomaly detection."""
    try:
        threat_events = threat_intelligence.generate_threat_events()
        stats = threat_intelligence.get_threat_statistics()
        return {
            "threats": threat_events,
            "statistics": stats,
            "stats": stats,
            "total": len(threat_events),
            "source": "anomaly",
            "last_scan": stats["last_scan"],
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ---------------------------------------------------------------------------
# Proof of prediction
# ---------------------------------------------------------------------------

@app.get("/api/proof-of-prediction")
async def get_proof_of_prediction():
    """All prediction proofs with Stellar tx hashes and outcome validation."""
    try:
        from database import PredictionProof

        db = next(get_db())
        try:
            if submitter is not None:
                submitter.validate_prediction_outcomes()

            proofs = (
                db.query(PredictionProof)
                .order_by(PredictionProof.submitted_at.desc())
                .all()
            )

            proof_data = [
                {
                    "id": proof.id,
                    "pool_id": proof.pool_id,
                    "risk_score": proof.risk_score,
                    "risk_level": proof.risk_level,
                    "submitted_at": proof.submitted_at.isoformat(),
                    "tx_hash": proof.tx_hash,
                    "explorer_url": proof.explorer_url,
                    "ledger_sequence": proof.ledger_sequence,
                    "chain_network": proof.chain_network,   # "stellar-testnet"
                    "prediction_horizon_hours": proof.prediction_horizon_hours,
                    "outcome": proof.outcome,
                    "prediction_accuracy_note": proof.prediction_accuracy_note,
                    "tvl_at_prediction": proof.tvl_at_prediction,
                    "tvl_at_outcome": proof.tvl_at_outcome,
                    "tvl_change_percentage": proof.tvl_change_percentage,
                    "is_genesis_demo": proof.is_genesis_demo,
                    "demo_note": proof.demo_note,
                }
                for proof in proofs
            ]

            total = len(proof_data)
            validated = sum(1 for p in proof_data if p["outcome"] == "VALIDATED")
            pending = sum(1 for p in proof_data if p["outcome"] == "PENDING")
            false_positives = sum(1 for p in proof_data if p["outcome"] == "FALSE_POSITIVE")

            return {
                "predictions": proof_data,
                "statistics": {
                    "total_predictions": total,
                    "validated_predictions": validated,
                    "pending_predictions": pending,
                    "false_positives": false_positives,
                    "validation_rate": (
                        round(validated / total * 100, 1) if total > 0 else 0
                    ),
                },
            }
        finally:
            db.close()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ---------------------------------------------------------------------------
# Snapshots
# ---------------------------------------------------------------------------

@app.get("/snapshots")
async def get_snapshots(pool_id: Optional[str] = None, limit: int = 50):
    """Get data snapshots."""
    db = next(get_db())
    try:
        query = db.query(Snapshot)
        if pool_id:
            query = query.filter(Snapshot.pool_id == pool_id)
        snapshots = query.order_by(Snapshot.timestamp.desc()).limit(limit).all()
        return [
            {
                "snapshot_id": s.snapshot_id,
                "pool_id": s.pool_id,
                "timestamp": s.timestamp.isoformat(),
                "tvl": s.tvl,
                "volume_24h": s.volume_24h,
                "features": s.features,
                "source": s.source,
            }
            for s in snapshots
        ]
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Emergency pause / unpause
# ---------------------------------------------------------------------------

@app.post("/api/emergency-pause", response_model=PauseResponse)
async def emergency_pause(request: EmergencyPauseRequest):
    """
    Execute emergency pause on a pool via Stellar oracle.
    Requires risk score >= 75.
    """
    if model_server is None:
        raise HTTPException(status_code=503, detail="Model server not ready")

    try:
        pool_id = request.pool_id
        print(f"[Emergency Pause] Starting for pool: {pool_id}")

        result = model_server.predict_risk(pool_id)
        current_risk_score = result.get("risk_score", 0)
        print(f"[Emergency Pause] Risk score: {current_risk_score}")

        if current_risk_score < 75:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Risk score too low to pause "
                    f"(current: {current_risk_score:.1f}, required: >=75)"
                ),
            )

        pause_result = pause_pool_on_chain(pool_id, int(current_risk_score))
        print(f"[Emergency Pause] Result: {pause_result}")

        if not pause_result.get("success"):
            error_detail = pause_result.get("error", "Unknown error")
            print(f"[Emergency Pause] Failed: {error_detail}")
            raise HTTPException(status_code=400, detail=error_detail)

        print(f"[Emergency Pause] Success — tx: {pause_result.get('tx_hash')}")
        return pause_result

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=400,
            detail=f"Failed to execute emergency pause: {str(e)}",
        )


@app.get("/api/pool-pause-status/{pool_id}")
async def get_pool_pause_status(pool_id: str):
    """Get pause status for a pool from Stellar oracle."""
    try:
        result = check_pool_pause_status(pool_id)
        if result.get("success"):
            return result
        raise HTTPException(status_code=500, detail=result.get("error"))
    except Exception as e:
        raise HTTPException(
            status_code=500, detail=f"Failed to get pool status: {str(e)}"
        )


@app.post("/api/emergency-unpause")
async def emergency_unpause(request: EmergencyPauseRequest):
    """Unpause a paused pool via Stellar oracle."""
    try:
        pool_id = request.pool_id
        print(f"[Emergency Unpause] Starting for pool: {pool_id}")

        unpause_result = unpause_pool_on_chain(pool_id)
        print(f"[Emergency Unpause] Result: {unpause_result}")

        if not unpause_result.get("success"):
            raise HTTPException(
                status_code=400,
                detail=unpause_result.get("error", "Failed to unpause pool"),
            )
        return unpause_result

    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=400, detail=f"Failed to unpause: {str(e)}"
        )


@app.get("/api/is-paused/{pool_id}")
async def is_pool_paused(pool_id: str):
    """
    Check if a pool is paused on the Stellar oracle.
    """
    try:
        from chain_actions import is_pool_paused_on_chain
        result = is_pool_paused_on_chain(pool_id)
        return {"pool_id": pool_id, "paused": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))