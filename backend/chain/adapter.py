from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional


@dataclass
class RiskPayload:
    protocol_id: str
    risk_score: int
    model_version: str
    timestamp: int
    sequence: int


@dataclass
class SubmissionResult:
    tx_hash: str
    ledger_sequence: int
    status: str
    explorer_url: str
    error: Optional[str] = None


class ChainAdapter(ABC):
    @abstractmethod
    def sign_and_submit_risk(self, payload: RiskPayload) -> SubmissionResult:
        raise NotImplementedError

    @abstractmethod
    def get_latest_risk(self, protocol_id: str) -> dict:
        raise NotImplementedError

    @abstractmethod
    def pause_protocol(self, protocol_id: str) -> SubmissionResult:
        raise NotImplementedError

    @abstractmethod
    def unpause_protocol(self, protocol_id: str) -> SubmissionResult:
        raise NotImplementedError

    @abstractmethod
    def build_explorer_url(self, tx_hash: str) -> str:
        raise NotImplementedError

    @abstractmethod
    def verify_submission(self, tx_hash: str) -> dict:
        raise NotImplementedError
