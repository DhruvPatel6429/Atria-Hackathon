import hashlib
import logging
import re
import shutil
import subprocess
import time
from typing import Any, Dict

from stellar_sdk import Keypair, Network, Server

from config import settings
from chain.adapter import ChainAdapter, RiskPayload, SubmissionResult

logger = logging.getLogger(__name__)


class StellarAdapter(ChainAdapter):
    def __init__(self):
        self.network_passphrase = (
            Network.TESTNET_NETWORK_PASSPHRASE
            if settings.STELLAR_NETWORK == "testnet"
            else Network.PUBLIC_NETWORK_PASSPHRASE
        )
        self.oracle_contract_id = settings.STELLAR_ORACLE_CONTRACT_ID
        self.consumer_contract_id = settings.STELLAR_CONSUMER_CONTRACT_ID
        self.rpc_url = settings.STELLAR_RPC_URL
        self.horizon_server = Server(horizon_url=settings.STELLAR_HORIZON_URL)
        self.keypair = None
        if settings.STELLAR_SIGNER_SECRET_KEY:
            self.keypair = Keypair.from_secret(settings.STELLAR_SIGNER_SECRET_KEY)
        self.signer_identity = "veririsk-signer"
        self.signer_public_key = self._resolve_signer_public_key()

    def _resolve_signer_public_key(self) -> str:
        if self.keypair:
            return self.keypair.public_key

        if not shutil.which("stellar"):
            return ""

        try:
            out = subprocess.check_output(
                ["stellar", "keys", "address", self.signer_identity],
                text=True,
                stderr=subprocess.STDOUT,
                encoding="utf-8",
            )
            return out.strip().splitlines()[-1].strip()
        except Exception as exc:
            logger.debug(
                "Unable to resolve Stellar signer identity %s: %s",
                self.signer_identity,
                exc,
            )
            return ""

    def _protocol_id_to_bytes32(self, protocol_id: str) -> bytes:
        return hashlib.sha256(protocol_id.encode("utf-8")).digest()

    def _build_mock_tx_hash(self, payload: RiskPayload) -> str:
        body = f"{payload.protocol_id}:{payload.risk_score}:{payload.timestamp}:{time.time()}"
        return hashlib.sha256(body.encode("utf-8")).hexdigest()

    def _require_oracle_contract_id(self) -> str:
        if not self.oracle_contract_id:
            raise RuntimeError("STELLAR_ORACLE_CONTRACT_ID is not configured")
        return self.oracle_contract_id

    def _require_consumer_contract_id(self) -> str:
        if not self.consumer_contract_id:
            raise RuntimeError("STELLAR_CONSUMER_CONTRACT_ID is not configured")
        return self.consumer_contract_id

    def _protocol_id_hex(self, protocol_id: str) -> str:
        return self._protocol_id_to_bytes32(protocol_id).hex()

    def _extract_tx_hash(self, output: str) -> str:
        match = re.search(
            r"https://stellar\.expert/explorer/testnet/tx/([a-fA-F0-9]{64})",
            output or "",
        )
        if match:
            return match.group(1)
        if "Transaction submitted successfully" in output:
            matches = re.findall(r"\b[a-fA-F0-9]{64}\b", output)
            return matches[-1] if matches else ""
        return ""

    def _check_signer(self) -> SubmissionResult | None:
        """Return a FAILED SubmissionResult if no signer is available, else None."""
        if not shutil.which("stellar"):
            return SubmissionResult(
                tx_hash="",
                ledger_sequence=0,
                status="FAILED",
                explorer_url="",
                error="stellar CLI is not installed",
            )
        if not self.signer_public_key:
            return SubmissionResult(
                tx_hash="",
                ledger_sequence=0,
                status="FAILED",
                explorer_url="",
                error=(
                    "No Stellar signer is configured. Set STELLAR_SIGNER_SECRET_KEY "
                    "or create the 'veririsk-signer' CLI identity."
                ),
            )
        return None

    def _run_invoke(self, cmd: list) -> SubmissionResult:
        """Execute a stellar contract invoke command and return a SubmissionResult."""
        try:
            out = subprocess.check_output(
                cmd, text=True, stderr=subprocess.STDOUT, encoding="utf-8"
            )
            logger.warning("Stellar CLI output: %s", out)
            if "Transaction submitted successfully" not in out:
                return SubmissionResult(
                    tx_hash="",
                    ledger_sequence=0,
                    status="FAILED",
                    explorer_url="",
                    error=out.strip(),
                )
            tx_hash = self._extract_tx_hash(out)
            return SubmissionResult(
                tx_hash=tx_hash,
                ledger_sequence=0,
                status="PENDING" if tx_hash else "CONFIRMED",
                explorer_url=self.build_explorer_url(tx_hash) if tx_hash else "",
                error=None,
            )
        except subprocess.CalledProcessError as exc:
            logger.error("Soroban invoke failed: %s", exc.output)
            return SubmissionResult(
                tx_hash="",
                ledger_sequence=0,
                status="FAILED",
                explorer_url="",
                error=(exc.output or str(exc)).strip(),
            )
        except Exception as exc:
            return SubmissionResult(
                tx_hash="",
                ledger_sequence=0,
                status="FAILED",
                explorer_url="",
                error=str(exc),
            )

    def _invoke_oracle_contract(self, fn_name: str, args: Dict[str, Any]) -> SubmissionResult:
        """Invoke a function on the oracle contract."""
        guard = self._check_signer()
        if guard:
            return guard

        contract_id = self._require_oracle_contract_id()
        cmd = [
            "stellar", "contract", "invoke",
            "--id", contract_id,
            "--source", self.signer_identity,
            "--network", settings.STELLAR_NETWORK,
            "--network-passphrase", self.network_passphrase,
            "--rpc-url", self.rpc_url,
            "--", fn_name,
        ]
        for k, v in args.items():
            cmd.extend([f"--{k}", str(v)])

        return self._run_invoke(cmd)

    def _invoke_consumer_contract(self, fn_name: str, args: Dict[str, Any]) -> SubmissionResult:
        """Invoke a function on the consumer contract."""
        guard = self._check_signer()
        if guard:
            return guard

        contract_id = self._require_consumer_contract_id()
        cmd = [
            "stellar", "contract", "invoke",
            "--id", contract_id,
            "--source", self.signer_identity,
            "--network", settings.STELLAR_NETWORK,
            "--network-passphrase", self.network_passphrase,
            "--rpc-url", self.rpc_url,
            "--", fn_name,
        ]
        for k, v in args.items():
            cmd.extend([f"--{k}", str(v)])

        return self._run_invoke(cmd)

    # ------------------------------------------------------------------ #
    #  Public interface                                                    #
    # ------------------------------------------------------------------ #

    def sign_and_submit_risk(self, payload: RiskPayload) -> SubmissionResult:
        try:
            return self._invoke_oracle_contract(
                "submit_risk",
                {
                    "oracle_signer": self.signer_public_key,
                    "protocol_id": self._protocol_id_hex(payload.protocol_id),
                    "risk_score": payload.risk_score,
                    "model_version": payload.model_version,
                    "timestamp": payload.timestamp,
                },
            )
        except Exception as exc:
            logger.exception("Stellar submission failed")
            return SubmissionResult(
                tx_hash="",
                ledger_sequence=0,
                status="FAILED",
                explorer_url="",
                error=str(exc),
            )

    def get_latest_risk(self, protocol_id: str) -> dict:
        return {
            "protocol_id": protocol_id,
            "status": "UNAVAILABLE",
            "message": "Direct Soroban storage read is not yet wired in this adapter",
        }

    def pause_protocol(self, protocol_id: str) -> SubmissionResult:
        # Rust fn: pause_pool(env, pool_id: BytesN<32>, caller: Address)
        return self._invoke_consumer_contract(
            "pause_protocol",
            {
                "protocol_id": self._protocol_id_hex(protocol_id),
                "caller": self.signer_public_key,
            },
        )

    def unpause_protocol(self, protocol_id: str) -> SubmissionResult:
        # Rust fn: unpause_pool(env, pool_id: BytesN<32>, caller: Address)
        return self._invoke_consumer_contract(
            "unpause_protocol",
            {
                "protocol_id": self._protocol_id_hex(protocol_id),
                "caller": self.signer_public_key,
            },
        )

    def is_pool_paused(self, protocol_id: str) -> bool:
        if not shutil.which("stellar"):
            logger.warning("stellar CLI not installed — returning False for pause status")
            return False

        if not self.consumer_contract_id:
            logger.warning("STELLAR_CONSUMER_CONTRACT_ID not set — returning False")
            return False

        cmd = [
            "stellar", "contract", "invoke",
            "--id", self.consumer_contract_id,
            "--source", self.signer_identity,
            "--network", settings.STELLAR_NETWORK,
            "--network-passphrase", self.network_passphrase,
            "--rpc-url", self.rpc_url,
            "--", "is_paused",   # ✅ FIXED
            "--protocol_id", self._protocol_id_hex(protocol_id),   # ✅ FIXED
        ]

        logger.warning("Checking pause status with cmd: %s", cmd)

        try:
            out = subprocess.check_output(
                cmd, text=True, stderr=subprocess.STDOUT, encoding="utf-8"
            )
            logger.warning("Pause status output: %s", out)
            return "true" in out.lower()
        except subprocess.CalledProcessError as exc:
            logger.warning("Failed to check pause status: %s", exc.output)
            return False
        except Exception as exc:
            logger.warning("Failed to check pause status: %s", exc)
            return False

    def build_explorer_url(self, tx_hash: str) -> str:
        if not tx_hash:
            return ""
        return f"{settings.STELLAR_EXPLORER_BASE}/{tx_hash}"

    def verify_submission(self, tx_hash: str) -> Dict[str, Any]:
        try:
            record = self.horizon_server.transactions().transaction(tx_hash).call()
            return {
                "verified": bool(record.get("successful")),
                "ledger_sequence": record.get("ledger", 0),
                "explorer_url": self.build_explorer_url(tx_hash),
                "fee_charged": record.get("fee_charged"),
            }
        except Exception as exc:
            return {
                "verified": False,
                "ledger_sequence": 0,
                "explorer_url": self.build_explorer_url(tx_hash),
                "error": str(exc),
            }