#!/bin/bash
set -e
set -o pipefail

echo "=== VeriRisk Stellar Deployment ==="
echo "Network: testnet"

if ! command -v stellar >/dev/null 2>&1; then
  echo "Error: stellar CLI is not installed. Install with: cargo install stellar-cli --locked"
  exit 1
fi

export STELLAR_NETWORK=testnet
export STELLAR_RPC_URL=https://soroban-testnet.stellar.org
export STELLAR_HORIZON_URL=https://horizon-testnet.stellar.org
export NETWORK_PASSPHRASE="Test SDF Network ; September 2015"


if ! stellar keys ls | grep -q "veririsk-signer"; then
  echo "Identity 'veririsk-signer' not found. Generating and funding a new testnet identity..."
  stellar keys generate veririsk-signer --fund --secure-store --network testnet
fi

stellar keys use veririsk-signer

echo "Building oracle contract..."
cd oracle
cargo build --target wasm32v1-none --release
ORACLE_WASM="$PWD/../target/wasm32v1-none/release/veririsk_oracle.wasm"

cd ../consumer
echo "Building consumer contract..."
cargo build --target wasm32v1-none --release
CONSUMER_WASM="$PWD/../target/wasm32v1-none/release/veririsk_consumer.wasm"
cd ..

echo "Optimizing WASMs..."
stellar contract optimize --wasm "$ORACLE_WASM"
stellar contract optimize --wasm "$CONSUMER_WASM"

ORACLE_WASM_OPT="${ORACLE_WASM%.wasm}.optimized.wasm"
CONSUMER_WASM_OPT="${CONSUMER_WASM%.wasm}.optimized.wasm"

echo "Deploying VeriRisk Oracle contract..."
ORACLE_ID=$(stellar contract deploy \
  --wasm $ORACLE_WASM_OPT \
  --source veririsk-signer \
  --network testnet)

echo "Deploying VeriRisk Consumer contract..."
CONSUMER_ID=$(stellar contract deploy \
  --wasm $CONSUMER_WASM_OPT \
  --source veririsk-signer \
  --network testnet)

echo "Initializing Oracle contract..."
SIGNER_PUBLIC=$(stellar keys address veririsk-signer)
stellar contract invoke \
  --id $ORACLE_ID \
  --source veririsk-signer \
  --network testnet \
  -- initialize \
  --admin $SIGNER_PUBLIC \
  --oracle_signer $SIGNER_PUBLIC

echo "Initializing Consumer contract..."
stellar contract invoke \
  --id $CONSUMER_ID \
  --source veririsk-signer \
  --network testnet \
  -- initialize \
  --admin $SIGNER_PUBLIC \
  --oracle_contract $ORACLE_ID \
  --risk_threshold 7000

echo "=== Deployment Complete ==="
echo "STELLAR_ORACLE_CONTRACT_ID=$ORACLE_ID"
echo "STELLAR_CONSUMER_CONTRACT_ID=$CONSUMER_ID"

mkdir -p ../deployments
TS=$(date +%s)
OUT_FILE="../deployments/stellar-testnet-${TS}.json"
LATEST_FILE="../deployments/stellar-testnet-latest.json"
cat > "$OUT_FILE" <<EOF
{
  "network": "stellar-testnet",
  "oracle_contract_id": "$ORACLE_ID",
  "consumer_contract_id": "$CONSUMER_ID",
  "deployer_identity": "veririsk-signer",
  "deployed_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF
cp "$OUT_FILE" "$LATEST_FILE"
echo "Saved deployment metadata: $OUT_FILE"
