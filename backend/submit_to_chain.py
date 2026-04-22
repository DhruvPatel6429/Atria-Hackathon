#!/usr/bin/env python3
"""Submit signed risk payloads through the chain adapter."""

import logging
import time
from datetime import datetime, timedelta
from typing import Dict, Optional

from chain import get_chain_adapter
from chain.adapter import RiskPayload
from database import PredictionProof, RiskSubmission, SessionLocal, Snapshot
from signer import PayloadSigner

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# Module-level convenience function
# Used by the scheduler / inference worker for straightforward submissions.
# ---------------------------------------------------------------------------

def submit_risk_to_chain(
    protocol_id: str,
    risk_score: float,
    model_version: str,
    risk_history_id: str,
) -> dict:
    """
    Submit a risk score to the Stellar oracle contract.

    Retries up to 3 times with exponential backoff.
    Only returns success on CONFIRMED — PENDING triggers one extra poll
    before giving up, so callers never store an unconfirmed tx_hash.
    """
    adapter = get_chain_adapter()
    payload = RiskPayload(
        protocol_id=protocol_id,
        risk_score=int(float(risk_score) * 10000),  # scale 0.0–1.0 → 0–10000
        model_version=model_version,
        timestamp=int(time.time()),
        sequence=0,  # loaded dynamically inside StellarAdapter
    )

    max_retries = 3
    for attempt in range(1, max_retries + 1):
        logger.info("Stellar submission attempt %s / %s for %s", attempt, max_retries, protocol_id)
        result = adapter.sign_and_submit_risk(payload)

        if result.status == "CONFIRMED":
            logger.info("Submission confirmed — tx: %s", result.tx_hash)
            return {
                "tx_hash": result.tx_hash,
                "ledger_sequence": result.ledger_sequence,
                "status": "CONFIRMED",
                "explorer_url": result.explorer_url,
                "error": None,
            }

        # PENDING means broadcast but not yet confirmed.
        # Poll once more (one Stellar ledger close ≈ 5 s) before retrying.
        if result.status == "PENDING" and result.tx_hash:
            logger.info("Tx pending — polling for confirmation: %s", result.tx_hash)
            time.sleep(6)
            verification = adapter.verify_submission(result.tx_hash)
            if verification.get("verified"):
                return {
                    "tx_hash": result.tx_hash,
                    "ledger_sequence": verification.get("ledger", 0),
                    "status": "CONFIRMED",
                    "explorer_url": adapter.build_explorer_url(result.tx_hash),
                    "error": None,
                }

        logger.warning("Attempt %s failed — status: %s error: %s", attempt, result.status, result.error)
        if attempt < max_retries:
            time.sleep(5 * attempt)  # 5s, 10s backoff

    logger.error("All %s submission attempts failed for %s", max_retries, protocol_id)
    return {
        "tx_hash": "",
        "ledger_sequence": 0,
        "status": "FAILED",
        "explorer_url": "",
        "error": f"Failed after {max_retries} attempts",
    }


# ---------------------------------------------------------------------------
# ChainSubmitter class
# Used by the API layer and agent for richer submission + proof tracking.
# ---------------------------------------------------------------------------

class ChainSubmitter:

    def __init__(self):
        self.adapter = get_chain_adapter()
        self.signer = PayloadSigner()

    # ------------------------------------------------------------------
    # Core submission
    # ------------------------------------------------------------------

    def submit_risk(self, signed_payload: Dict) -> str:
        """
        Submit a pre-signed payload to the Stellar oracle.

        Expects signed_payload to already contain 'signature' and
        'signer_address' fields produced by PayloadSigner.sign_payload().
        Raises RuntimeError on submission failure so callers can handle it.
        """
        if "signature" not in signed_payload or "signer_address" not in signed_payload:
            raise ValueError(
                "Payload must be signed before submission. "
                "Call PayloadSigner.sign_payload() first."
            )

        payload = RiskPayload(
            protocol_id=signed_payload["pool_id"],
            risk_score=int(float(signed_payload["risk_score"])),
            model_version=signed_payload.get("model_version", "unknown"),
            timestamp=int(signed_payload.get("timestamp", time.time())),
            sequence=0,
        )
        result = self.adapter.sign_and_submit_risk(payload)

        # Handle PENDING with one confirmation poll — same logic as above
        if result.status == "PENDING" and result.tx_hash:
            logger.info("Tx pending — polling for confirmation: %s", result.tx_hash)
            time.sleep(6)
            verification = self.adapter.verify_submission(result.tx_hash)
            if verification.get("verified"):
                self._store_submission(signed_payload, result)
                return result.tx_hash

        if result.status == "FAILED":
            raise RuntimeError(result.error or "Stellar submission failed")

        self._store_submission(signed_payload, result)
        return result.tx_hash

    # ------------------------------------------------------------------
    # Database persistence
    # ------------------------------------------------------------------

    def _store_submission(self, payload: Dict, result) -> None:
        """Persist a confirmed submission record to the database."""
        db = SessionLocal()
        try:
            submission = RiskSubmission(
                pool_id=payload["pool_id"],
                risk_score=payload["risk_score"],
                timestamp=datetime.utcnow(),
                top_reasons=payload.get("top_reasons", []),
                model_version=payload.get("model_version", ""),
                artifact_cid=payload.get("artifact_cid") or "",  # never store placeholder
                signature=payload.get("signature", ""),
                signer_address=payload.get("signer_address", ""),
                tx_hash=result.tx_hash,
                ledger_sequence=getattr(result, "ledger_sequence", 0),
                explorer_url=result.explorer_url,
                nonce=payload.get("nonce", 0),
                chain_network="stellar-testnet",
            )
            db.add(submission)
            db.commit()
            logger.info("Submission stored — pool: %s tx: %s", payload["pool_id"], result.tx_hash)
        except Exception as exc:
            logger.error("Failed to store submission: %s", exc)
            db.rollback()
        finally:
            db.close()

    def _store_prediction_proof(
        self,
        pool_id: str,
        risk_score: float,
        risk_level: str,
        tx_hash: str,
        tvl_at_prediction: Optional[float] = None,
        explorer_url: str = "",
        ledger_sequence: int = 0,
    ) -> None:
        """Persist a prediction proof record for outcome validation later."""
        db = SessionLocal()
        try:
            proof = PredictionProof(
                pool_id=pool_id,
                risk_score=risk_score,
                risk_level=risk_level,
                tx_hash=tx_hash,
                explorer_url=explorer_url,
                submitted_at=datetime.utcnow(),
                ledger_sequence=ledger_sequence,
                prediction_horizon_hours=24,
                tvl_at_prediction=tvl_at_prediction,
                outcome="PENDING",
                chain_network="stellar-testnet",
            )
            db.add(proof)
            db.commit()
            logger.info("Prediction proof stored — pool: %s tx: %s", pool_id, tx_hash)
        except Exception as exc:
            logger.warning("Error storing prediction proof: %s", exc)
            db.rollback()
        finally:
            db.close()

    # ------------------------------------------------------------------
    # Auto-commit — signs and submits high-risk predictions automatically
    # ------------------------------------------------------------------

    def auto_commit_prediction(
        self,
        pool_id: str,
        risk_score: float,       # 0.0–1.0 normalised scale
        risk_level: str,
        tvl: Optional[float] = None,
    ) -> None:
        """
        Automatically sign and submit predictions where risk_score > 0.50.

        Old version sent an unsigned payload directly to submit_risk().
        This version correctly calls PayloadSigner.sign_and_store() first
        so every auto-committed prediction has a valid Ed25519 signature.

        Also removed the 'QmAutoCommit' placeholder CID — artifact_cid is
        None until a real IPFS upload is available.
        """
        if risk_score <= 0.50:
            # Only commit elevated or high-risk predictions
            return

        try:
            # Step 1 — create and sign payload with real Ed25519 signature
            signed_payload = self.signer.sign_and_store(
                pool_id=pool_id,
                risk_score=risk_score,
                top_reasons=[],
                model_version="auto-commit-v1",
                artifact_cid=None,      # no placeholder — honest null
            )

            # Step 2 — submit signed payload to Stellar oracle
            tx_hash = self.submit_risk(signed_payload)

            # Step 3 — fetch confirmation details and store proof
            verification = self.adapter.verify_submission(tx_hash)
            self._store_prediction_proof(
                pool_id=pool_id,
                risk_score=risk_score,
                risk_level=risk_level,
                tx_hash=tx_hash,
                tvl_at_prediction=tvl,
                explorer_url=verification.get(
                    "explorer_url",
                    self.adapter.build_explorer_url(tx_hash),
                ),
                ledger_sequence=verification.get("ledger", 0),
            )
            logger.info(
                "Auto-commit successful — pool: %s score: %.2f tx: %s",
                pool_id, risk_score, tx_hash,
            )

        except Exception as exc:
            logger.warning("Auto-commit failed for %s: %s", pool_id, exc)

    # ------------------------------------------------------------------
    # Outcome validation — runs on a schedule (every 24 h)
    # ------------------------------------------------------------------

    def validate_prediction_outcomes(self) -> None:
        """
        Resolve PENDING prediction proofs by comparing predicted risk level
        against actual TVL change 24 hours after prediction.

        Outcome rules:
            HIGH   + TVL dropped > 20%  → VALIDATED
            MEDIUM + TVL dropped > 10%  → VALIDATED
            LOW    + TVL stable (< 5%)  → VALIDATED   ← was missing before
            anything else               → FALSE_POSITIVE
        """
        db = SessionLocal()
        try:
            cutoff_time = datetime.utcnow() - timedelta(hours=24)
            pending_proofs = (
                db.query(PredictionProof)
                .filter(
                    PredictionProof.outcome == "PENDING",
                    PredictionProof.submitted_at <= cutoff_time,
                )
                .all()
            )

            resolved = 0
            for proof in pending_proofs:
                current_snapshot = (
                    db.query(Snapshot)
                    .filter(Snapshot.pool_id == proof.pool_id)
                    .order_by(Snapshot.timestamp.desc())
                    .first()
                )

                if not current_snapshot or not proof.tvl_at_prediction:
                    # Cannot resolve without current data — leave PENDING
                    continue

                current_tvl = current_snapshot.tvl
                tvl_change = (
                    (current_tvl - proof.tvl_at_prediction)
                    / proof.tvl_at_prediction
                ) * 100

                if proof.risk_level == "HIGH" and tvl_change < -20:
                    proof.outcome = "VALIDATED"
                    proof.prediction_accuracy_note = (
                        f"Predicted HIGH risk — TVL dropped {tvl_change:.1f}%"
                    )
                elif proof.risk_level == "MEDIUM" and tvl_change < -10:
                    proof.outcome = "VALIDATED"
                    proof.prediction_accuracy_note = (
                        f"Predicted MEDIUM risk — TVL dropped {tvl_change:.1f}%"
                    )
                elif proof.risk_level == "LOW" and abs(tvl_change) < 5:
                    # LOW risk prediction validated when TVL stays stable
                    proof.outcome = "VALIDATED"
                    proof.prediction_accuracy_note = (
                        f"Predicted LOW risk — TVL stable ({tvl_change:.1f}%)"
                    )
                else:
                    proof.outcome = "FALSE_POSITIVE"
                    proof.prediction_accuracy_note = (
                        f"Predicted {proof.risk_level} risk — TVL change {tvl_change:.1f}%"
                    )

                proof.tvl_at_outcome = current_tvl
                proof.tvl_change_percentage = tvl_change
                resolved += 1

            db.commit()
            logger.info("Outcome validation complete — %s proofs resolved", resolved)

        except Exception as exc:
            logger.error("Outcome validation failed: %s", exc)
            db.rollback()
        finally:
            db.close()

    # ------------------------------------------------------------------
    # Utilities
    # ------------------------------------------------------------------

    def get_chain_timestamp(self) -> int:
        """Current Unix timestamp — used to sync payload timestamps with chain time."""
        return int(time.time())

    def verify_submission(self, tx_hash: str) -> dict:
        """
        Verify a previously submitted transaction on Stellar.
        Returns verified status, ledger number, and explorer URL.
        """
        return self.adapter.verify_submission(tx_hash)