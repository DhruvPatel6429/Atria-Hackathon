# VeriRisk Deployment Guide (Stellar/Soroban)

## Prerequisites

- Rust toolchain
- Stellar CLI
- Python backend environment
- Funded Stellar testnet account

## Install Toolchain

```bash
# Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
rustup target add wasm32v1-none

# Stellar CLI
cargo install stellar-cli --locked
```

## Configure Secrets

Set backend environment variables:

```env
STELLAR_SIGNER_SECRET_KEY=
STELLAR_ORACLE_CONTRACT_ID=CXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
STELLAR_CONSUMER_CONTRACT_ID=CXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
STELLAR_NETWORK=testnet
STELLAR_RPC_URL=https://soroban-testnet.stellar.org
STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org
STELLAR_EXPLORER_BASE=https://stellar.expert/explorer/testnet/tx
```

The backend does not need a special Stellar API key when using the public testnet RPC and Horizon endpoints above. If you use a private provider, replace those URLs with the provider's endpoints.

## Create and Fund Testnet Signer

```bash
stellar keys generate veririsk-signer --fund --network testnet
stellar keys show veririsk-signer
```

If `veririsk-signer` already exists, you can skip generation and keep reusing that local CLI identity.

Friendbot: https://friendbot.stellar.org

## Deploy Contracts

```bash
cd contracts/stellar
bash deploy.sh
```

The script builds WASM artifacts, deploys oracle and consumer contracts, and initializes both contracts.

## Update Backend

Copy the output contract IDs from `deploy.sh` into backend environment values:

- `STELLAR_ORACLE_CONTRACT_ID`
- `STELLAR_CONSUMER_CONTRACT_ID`

## Verify Deployment

- Transaction explorer: `https://stellar.expert/explorer/testnet/tx/<tx_hash>`
- Contract explorer: `https://stellar.expert/explorer/testnet/contract/<contract_id>`

## Start Services

```bash
cd backend
uvicorn api_server:app --host 0.0.0.0 --port 8001 --reload

cd ../frontend
npm run dev
```

## Notes

- Ethereum/Sepolia deployment flow has been retired.
- Hardhat and Solidity build/verify commands are no longer part of the production path.
