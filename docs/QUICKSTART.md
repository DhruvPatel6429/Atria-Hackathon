# VeriRisk Quickstart (Stellar)

This quickstart brings up backend and frontend, builds Soroban contracts, deploys to Stellar testnet, and wires contract IDs into backend config.

## 1. Prerequisites

- Python 3.10+
- Node.js 18+
- Rust stable with target `wasm32v1-none`
- Stellar CLI (`stellar`)

Install tooling:

```bash
rustup target add wasm32v1-none
cargo install stellar-cli --locked
```

## 2. Backend Setup

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Windows PowerShell:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## 3. Frontend Setup

```bash
cd frontend
npm install
```

## 4. Contract Build and Test

```bash
cd contracts/stellar
cargo build --workspace --target wasm32v1-none --release
cargo test --workspace
```

## 5. Configure Stellar Identity

Set your secret in environment and create identity once:

```bash
export STELLAR_SIGNER_SECRET_KEY="S..."
stellar keys add veririsk-signer --secret-key "$STELLAR_SIGNER_SECRET_KEY"
```

PowerShell:

```powershell
$env:STELLAR_SIGNER_SECRET_KEY="S..."
stellar keys add veririsk-signer --secret-key $env:STELLAR_SIGNER_SECRET_KEY
```

## 6. Deploy Contracts

Linux/macOS:

```bash
cd contracts/stellar
./deploy.sh
```

Windows PowerShell:

```powershell
cd contracts/stellar
.\deploy.ps1
```

Deployment output includes:

- `STELLAR_ORACLE_CONTRACT_ID`
- `STELLAR_CONSUMER_CONTRACT_ID`

and writes metadata to `contracts/deployments/stellar-testnet-latest.json`.

## 7. Update Backend Env

Create/update `backend/.env`:

```env
STELLAR_SIGNER_SECRET_KEY=
STELLAR_ORACLE_CONTRACT_ID=C...
STELLAR_CONSUMER_CONTRACT_ID=C...
STELLAR_NETWORK=testnet
STELLAR_RPC_URL=https://soroban-testnet.stellar.org
STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org
STELLAR_EXPLORER_BASE=https://stellar.expert/explorer/testnet/tx
```

If you already created the `veririsk-signer` identity with the Stellar CLI, the secret key can stay empty. The backend will use the local CLI identity for contract submission.

## 8. Run Services

Backend:

```bash
cd backend
source .venv/bin/activate
uvicorn api_server:app --host 0.0.0.0 --port 8001 --reload
```

Frontend:

```bash
cd frontend
npm run dev
```

## 9. Verify

- Backend health: `GET http://localhost:8001/health`
- Frontend: `http://localhost:3000`
- Contract explorer:
  - `https://stellar.expert/explorer/testnet/contract/<oracle_contract_id>`
  - `https://stellar.expert/explorer/testnet/contract/<consumer_contract_id>`
- Transaction explorer:
  - `https://stellar.expert/explorer/testnet/tx/<tx_hash>`
