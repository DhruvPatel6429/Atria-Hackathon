# VeriRisk Architecture (Stellar Migration)

## High-Level Flow

1. Data ingestion and feature extraction runs in backend services.
2. ML model infers risk score and explanations.
3. Backend signs/submits risk payload through a chain adapter.
4. Chain adapter targets Stellar Soroban contracts.
5. Frontend consumes API responses and uses `explorer_url` for transaction links.

## Backend Components

- FastAPI server: API endpoints, auth, orchestration.
- Model server: inference and explainability.
- Scheduler: periodic scoring/submission workflows.
- Chain adapter:
  - `backend/chain/adapter.py` (interface)
  - `backend/chain/stellar_adapter.py` (Stellar implementation)
- Persistence: SQLAlchemy models for snapshots, submissions, proofs, and defense logs.

## Chain Layer

- Network: Stellar Testnet.
- RPC: Soroban RPC endpoint.
- Indexing/verification: Horizon API.
- Explorer: stellar.expert testnet links.

### Soroban Contracts

- `contracts/stellar/oracle/src/lib.rs`
  - stores latest risk record per protocol
  - replay/staleness checks
  - pause/unpause controls
- `contracts/stellar/consumer/src/lib.rs`
  - sample risk-aware consumer/deposit gate

## Frontend

- Next.js dashboard and operator views.
- Uses backend-provided `explorer_url` and `ledger_sequence`.
- Wallet watchdog uses Stellar address format (`G...`).

## Data Model Migration

- `tx_hash` retained.
- `explorer_url` used for chain links.
- `ledger_sequence` replaces `block_number`.
- `chain_network` uses `stellar-testnet` by default.

## Operational Notes

- Legacy Ethereum/Sepolia components were replaced for chain submission paths.
- Soroban deployment is handled by `contracts/stellar/deploy.sh`.
