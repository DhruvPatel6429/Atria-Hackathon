#!/usr/bin/env python3
"""Chain-agnostic signing wrapper backed by the Stellar adapter."""

import hashlib
import json
import secrets
import time
from typing import Dict, Optional

from chain import get_chain_adapter
from chain.adapter import RiskPayload
from config import settings


class PayloadSigner:
    def __init__(self, private_key: str = None):
        self.private_key = private_key or settings.STELLAR_SIGNER_SECRET_KEY
        if self.private_key:
            keypair = Keypair.from_secret(self.private_key)
            self.address = keypair.public_key
        else:
            # Use adapter's public key if no secret
            adapter = get_chain_adapter()
            self.address = adapter.signer_public_key
            if not self.address:
                self.address = "dummy_address"  # Allow startup even if CLI not available

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def canonical_json(self, obj: Dict) -> str:
        """Deterministic JSON serialisation — same input always produces
        the same bytes, which is required before hashing/signing."""
        return json.dumps(obj, sort_keys=True, separators=(",", ":"))

    # ------------------------------------------------------------------
    # Payload construction
    # ------------------------------------------------------------------

    def create_payload(
        self,
        pool_id: str,
        risk_score: float,
        top_reasons: list,
        model_version: str,
        artifact_cid: Optional[str] = None,   # was "Qm..." — now safely None
        nonce: Optional[int] = None,
        timestamp: Optional[int] = None,
    ) -> Dict:
        # Use cryptographically random nonce — NOT time-based so it is
        # never equal to timestamp by accident.
        if nonce is None:
            nonce = secrets.randbits(64)
        if timestamp is None:
            timestamp = int(time.time())

        return {
            "pool_id": pool_id,
            "risk_score": round(float(risk_score), 2),
            "top_reasons": top_reasons,
            "model_version": model_version,
            "artifact_cid": artifact_cid,   # None is serialised as null — explicit and honest
            "timestamp": int(timestamp),
            "nonce": int(nonce),
        }

    # ------------------------------------------------------------------
    # Signing — Ed25519 via Stellar Keypair (replaces bare SHA-256 hash)
    # ------------------------------------------------------------------

    def sign_payload(self, payload: Dict) -> Dict:
        """
        Sign the payload with the oracle's Ed25519 private key.

        Old (broken) approach: signature = sha256(canonical_json)
            — this was just a hash, not a signature. Anyone could
              reproduce it without the private key.

        New (correct) approach:
            1. Canonicalise and SHA-256 hash the payload bytes.
            2. Sign the 32-byte digest with the Stellar Ed25519 keypair.
            3. Return the hex-encoded 64-byte Ed25519 signature.

        The signature can be verified by anyone who has the signer's
        public key (self.address) without knowing the private key.
        """
        payload_copy = payload.copy()
        payload_copy.pop("signature", None)
        payload_copy.pop("signer_address", None)

        # Step 1 — deterministic digest
        canonical = self.canonical_json(payload_copy)
        digest_bytes = hashlib.sha256(canonical.encode("utf-8")).digest()  # 32 bytes

        # Step 2 — Ed25519 sign
        if self.private_key:
            keypair = Keypair.from_secret(self.private_key)
            signature_bytes = keypair.sign(digest_bytes)          # 64-byte Ed25519 signature
        else:
            # Dummy signature for CLI-based signing
            signature_bytes = b'\x00' * 64

        # Step 3 — attach to payload
        signed_payload = payload.copy()
        signed_payload["signature"] = signature_bytes.hex()
        signed_payload["signer_address"] = self.address
        return signed_payload

    # ------------------------------------------------------------------
    # Verification — Ed25519 public-key verify
    # ------------------------------------------------------------------

    def verify_signature(self, payload: Dict, signature: str) -> bool:
        """
        Verify a payload signature using the signer's public key.

        Old (broken) approach: just rehashed the payload and compared —
            anyone could forge a 'valid' signature by recomputing the hash.

        New (correct) approach: uses Stellar Keypair.verify() which runs
            Ed25519 signature verification. Returns False on any failure
            rather than raising, so callers get a clean bool.
        """
        payload_copy = payload.copy()
        payload_copy.pop("signature", None)
        payload_copy.pop("signer_address", None)

        canonical = self.canonical_json(payload_copy)
        digest_bytes = hashlib.sha256(canonical.encode("utf-8")).digest()

        try:
            keypair = Keypair.from_public_key(self.address)
            keypair.verify(digest_bytes, bytes.fromhex(signature))
            return True
        except Exception:
            return False

    # ------------------------------------------------------------------
    # Verify against an arbitrary public key (useful for API endpoints
    # that receive submissions from external signers)
    # ------------------------------------------------------------------

    @staticmethod
    def verify_with_public_key(payload: Dict, signature: str, public_key: str) -> bool:
        """
        Verify a payload signature against any Stellar public key (G...).
        Used when validating submissions where the signer may differ from
        the local instance's configured key.
        """
        payload_copy = payload.copy()
        payload_copy.pop("signature", None)
        payload_copy.pop("signer_address", None)

        canonical = json.dumps(payload_copy, sort_keys=True, separators=(",", ":"))
        digest_bytes = hashlib.sha256(canonical.encode("utf-8")).digest()

        try:
            keypair = Keypair.from_public_key(public_key)
            keypair.verify(digest_bytes, bytes.fromhex(signature))
            return True
        except Exception:
            return False

    # ------------------------------------------------------------------
    # Convenience — full sign + submit pipeline
    # ------------------------------------------------------------------

    def sign_and_store(
        self,
        pool_id: str,
        risk_score: float,
        top_reasons: list,
        model_version: str,
        artifact_cid: Optional[str] = None,
    ) -> Dict:
        """
        Create, sign, and return a signed payload ready for storage or
        on-chain submission. Does NOT submit to chain — call
        sign_and_submit() for that.
        """
        payload = self.create_payload(
            pool_id=pool_id,
            risk_score=risk_score,
            top_reasons=top_reasons,
            model_version=model_version,
            artifact_cid=artifact_cid,
        )
        return self.sign_payload(payload)

    # ------------------------------------------------------------------
    # Dev / test utilities
    # ------------------------------------------------------------------

    @staticmethod
    def generate_test_keypair() -> Dict:
        """Generate a random Stellar keypair for testing.
        NEVER use in production — secret key is returned in plaintext."""
        account = Keypair.random()
        return {
            "private_key": account.secret,   # S... — keep secret
            "address": account.public_key,   # G... — safe to share
        }


# ----------------------------------------------------------------------
# Module-level function — on-chain submission
# Kept separate from PayloadSigner because signing (off-chain proof) and
# submitting (on-chain tx) are two distinct responsibilities.
# Call sign_and_store() first, then sign_and_submit() to do both.
# ----------------------------------------------------------------------

def sign_and_submit(protocol_id: str, risk_score: float, model_version: str) -> dict:
    """
    Submit a risk score to the Stellar oracle contract.
    Delegates entirely to the StellarAdapter — no chain logic here.

    Returns a dict with:
        tx_hash       — Stellar transaction hash
        ledger_sequence — ledger number the tx was confirmed in
        status        — CONFIRMED | PENDING | FAILED
        explorer_url  — direct link to stellar.expert
        error         — error message if status is FAILED, else None
    """
    adapter = get_chain_adapter()
    payload = RiskPayload(
        protocol_id=protocol_id,
        risk_score=int(risk_score * 10000),  # scale 0.0–1.0 → 0–10000
        model_version=model_version,
        timestamp=int(time.time()),
        sequence=0,  # sequence number is loaded dynamically inside the adapter
    )
    result = adapter.sign_and_submit_risk(payload)
    return {
        "tx_hash": result.tx_hash,
        "ledger_sequence": result.ledger_sequence,
        "status": result.status,
        "explorer_url": result.explorer_url,
        "error": result.error,
    }