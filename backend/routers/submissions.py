import logging
import random
import time
from datetime import datetime, timedelta
from typing import Any, Dict

from fastapi import APIRouter, Depends
from sqlalchemy import desc
from sqlalchemy.orm import Session

from chain import get_chain_adapter
from database import PredictionProof, get_db
from signer import PayloadSigner
from submit_to_chain import ChainSubmitter

logger = logging.getLogger(__name__)
router = APIRouter()
adapter = get_chain_adapter()


DEMO_POOLS = [
    ("high_risk_pool", 95.0, "HIGH"),
    ("critical_risk_pool", 88.0, "HIGH"),
    ("synthetic_aave_v3", 42.0, "MEDIUM"),
    ("curve_3pool", 28.0, "LOW"),
    ("compound_v2_eth", 71.0, "HIGH"),
    ("uniswap_v3_usdc_eth", 35.0, "MEDIUM"),
]


def _get_chain_status(tx_hash: str) -> Dict[str, Any]:
    if not tx_hash:
        return {"chain_status": "UNKNOWN", "ledger_sequence": None}

    verification = adapter.verify_submission(tx_hash)
    if verification.get("verified") is True:
        return {"chain_status": "CONFIRMED", "ledger_sequence": verification.get("ledger_sequence")}
    if verification.get("verified") is False and verification.get("error"):
        return {"chain_status": "PENDING", "ledger_sequence": verification.get("ledger_sequence")}
    return {"chain_status": "UNKNOWN", "ledger_sequence": verification.get("ledger_sequence")}


def _calculate_threat_class(pred: Any, all_predictions: list[Any]) -> str:
    if pred.risk_score >= 80:
        return "CRITICAL"

    previous_for_pool = None
    for row in all_predictions:
        if row.pool_id == pred.pool_id and row.submitted_at < pred.submitted_at:
            if previous_for_pool is None or row.submitted_at > previous_for_pool.submitted_at:
                previous_for_pool = row

    if previous_for_pool and (pred.risk_score - previous_for_pool.risk_score) >= 8:
        return "RISING"

    if pred.risk_level == "HIGH":
        return "DANGEROUS"

    if pred.risk_score >= 50:
        return "ALERT"

    return "WATCH"


def _is_submittable(threat_class: str) -> bool:
    return threat_class in ["CRITICAL", "RISING", "DANGEROUS"]


def _generate_demo_submissions(count: int = 12) -> list[dict]:
    rng = random.Random(42)
    now = datetime.utcnow()
    rows = []

    for idx in range(count):
        pool_id, base_score, level = rng.choice(DEMO_POOLS)
        score = round(max(0, min(100, base_score + rng.gauss(0, 5))), 1)
        hours_ago = idx * 2 + rng.randint(0, 1)
        ts = now - timedelta(hours=hours_ago)
        tx_hash = "".join(rng.choices("0123456789abcdef", k=64))

        rows.append(
            {
                "id": idx + 1,
                "pool_id": pool_id,
                "risk_score": score,
                "risk_level": level if score >= 66 else ("MEDIUM" if score >= 31 else "LOW"),
                "tx_hash": tx_hash,
                "ledger_sequence": 5800000 + rng.randint(0, 50000),
                "timestamp": ts.isoformat() + "Z",
                "validated": hours_ago > 1,
                "explorer_url": adapter.build_explorer_url(tx_hash),
                "chain_network": "stellar-testnet",
                "is_demo": True,
            }
        )

    return sorted(rows, key=lambda x: x["timestamp"], reverse=True)


@router.get("/submissions")
async def get_submissions(limit: int = 20, db: Session = Depends(get_db)):
    try:
        records = db.query(PredictionProof).order_by(PredictionProof.submitted_at.desc()).limit(limit).all()
    except Exception as exc:
        logger.warning("Submissions DB query failed: %s", exc)
        records = []

    if not records:
        demo = _generate_demo_submissions(12)
        return {
            "submissions": demo,
            "total": len(demo),
            "validated": len([r for r in demo if r["validated"]]),
            "source": "demo",
            "note": "Demo data shown because no persisted submissions are available yet",
        }

    rows = []
    for row in records:
        chain_meta = _get_chain_status(row.tx_hash)
        ledger_sequence = chain_meta["ledger_sequence"] or row.ledger_sequence
        rows.append(
            {
                "id": row.id,
                "pool_id": row.pool_id,
                "risk_score": float(row.risk_score or 0),
                "risk_level": row.risk_level,
                "tx_hash": row.tx_hash,
                "ledger_sequence": ledger_sequence,
                "timestamp": row.submitted_at.isoformat() + "Z" if row.submitted_at else datetime.utcnow().isoformat() + "Z",
                "validated": row.outcome == "VALIDATED",
                "explorer_url": row.explorer_url or (adapter.build_explorer_url(row.tx_hash) if row.tx_hash else None),
                "chain_status": chain_meta["chain_status"],
                "chain_network": row.chain_network or "stellar-testnet",
                "is_demo": False,
            }
        )

    return {
        "submissions": rows,
        "total": len(rows),
        "validated": len([r for r in rows if r["validated"]]),
        "source": "real",
        "note": None,
    }


@router.get("/proof-stats")
async def get_proof_stats(db: Session = Depends(get_db)):
    try:
        total = db.query(PredictionProof).count()
        validated = db.query(PredictionProof).filter(PredictionProof.outcome == "VALIDATED").count()
        submitted = db.query(PredictionProof).filter(PredictionProof.tx_hash != None).count()
    except Exception:
        total = validated = submitted = 0

    if total > 0:
        return {
            "committed": total,
            "submitted": submitted,
            "validated": validated,
            "source": "real",
            "note": f"Real predictions from model - {total} recorded, {submitted} submitted, {validated} validated",
        }

    return {
        "committed": 0,
        "submitted": 0,
        "validated": 0,
        "source": "empty",
        "note": "No predictions recorded yet",
    }


@router.get("/predictions-for-submission")
async def get_predictions_for_submission(db: Session = Depends(get_db)):
    try:
        all_predictions = db.query(PredictionProof).order_by(desc(PredictionProof.submitted_at)).limit(100).all()

        unsubmitted_all = [p for p in all_predictions if p.tx_hash is None]
        submitted_all = [p for p in all_predictions if p.tx_hash is not None]

        submittable = []
        for row in unsubmitted_all:
            threat_class = _calculate_threat_class(row, all_predictions)
            if _is_submittable(threat_class):
                submittable.append((row, threat_class))

        unsubmitted_list = [
            {
                "id": row.id,
                "pool_id": row.pool_id,
                "risk_score": row.risk_score,
                "risk_level": row.risk_level,
                "timestamp": row.submitted_at.isoformat() if row.submitted_at else datetime.utcnow().isoformat(),
                "tx_hash": None,
                "submitted": False,
                "threat_class": threat_class,
                "submittable": True,
            }
            for row, threat_class in submittable
        ]

        submitted_list = []
        for row in submitted_all:
            chain_meta = _get_chain_status(row.tx_hash)
            submitted_list.append(
                {
                    "id": row.id,
                    "pool_id": row.pool_id,
                    "risk_score": row.risk_score,
                    "risk_level": row.risk_level,
                    "timestamp": row.submitted_at.isoformat() if row.submitted_at else datetime.utcnow().isoformat(),
                    "tx_hash": row.tx_hash,
                    "ledger_sequence": chain_meta["ledger_sequence"] or row.ledger_sequence,
                    "explorer_url": row.explorer_url or (adapter.build_explorer_url(row.tx_hash) if row.tx_hash else None),
                    "outcome": getattr(row, "outcome", "PENDING"),
                    "chain_status": chain_meta["chain_status"],
                    "submitted": True,
                    "threat_class": _calculate_threat_class(row, all_predictions),
                    "submittable": False,
                    "chain_network": row.chain_network or "stellar-testnet",
                }
            )

        return {
            "unsubmitted": unsubmitted_list,
            "submitted": submitted_list,
            "total_unsubmitted": len(unsubmitted_list),
            "total_submitted": len(submitted_list),
            "total_all_unsubmitted": len(unsubmitted_all),
            "filtered_by_threat_class": True,
            "submittable_classes": ["CRITICAL", "RISING", "DANGEROUS"],
            "source": "real" if (unsubmitted_list or submitted_list) else "empty",
        }
    except Exception as exc:
        logger.error("Error fetching predictions: %s", exc)
        return {
            "unsubmitted": [],
            "submitted": [],
            "total_unsubmitted": 0,
            "total_submitted": 0,
            "source": "error",
            "error": str(exc),
        }


@router.post("/submit-predictions")
async def submit_predictions(db: Session = Depends(get_db)):
    try:
        submitter = ChainSubmitter()
        signer = PayloadSigner()

        all_predictions = db.query(PredictionProof).order_by(desc(PredictionProof.submitted_at)).limit(100).all()
        unsubmitted = [p for p in all_predictions if p.tx_hash is None]

        submittable_preds = []
        for pred in unsubmitted:
            threat_class = _calculate_threat_class(pred, all_predictions)
            if _is_submittable(threat_class):
                submittable_preds.append((pred, threat_class))

        if not submittable_preds:
            return {
                "status": "success",
                "submitted_count": 0,
                "message": "No submittable predictions found",
                "submissions": [],
                "filtered_count": len(unsubmitted),
            }

        submitted = []
        failed = []

        for pred, threat_class in submittable_preds:
            try:
                signed_payload = {
                    "pool_id": pred.pool_id,
                    "risk_score": pred.risk_score,
                    "timestamp": submitter.get_chain_timestamp(),
                    "artifact_cid": "QmVeriRisk",
                    "nonce": int(time.time_ns()) + int(pred.id or 0),
                    "model_version": "xgb-v2.4.1",
                }
                signed_payload = signer.sign_payload(signed_payload)
                tx = submitter.submit_risk(signed_payload)

                pred.tx_hash = tx
                pred.explorer_url = adapter.build_explorer_url(tx)
                pred.chain_network = "stellar-testnet"
                db.commit()

                submitted.append(
                    {
                        "pool_id": pred.pool_id,
                        "tx_hash": tx,
                        "risk_score": pred.risk_score,
                        "threat_class": threat_class,
                        "explorer_url": pred.explorer_url,
                    }
                )
            except Exception as exc:
                logger.error("Failed to submit %s: %s", pred.pool_id, exc)
                failed.append({"pool_id": pred.pool_id, "error": str(exc)})

        return {
            "status": "success" if submitted else "partial",
            "submitted_count": len(submitted),
            "failed_count": len(failed),
            "submissions": submitted,
            "failed": failed,
            "message": f"Submitted {len(submitted)} predictions to stellar-testnet",
        }
    except Exception as exc:
        logger.error("Submit predictions error: %s", exc)
        return {"status": "error", "message": str(exc), "submitted_count": 0}
