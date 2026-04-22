$ErrorActionPreference = "Stop"

Write-Host "=== VeriRisk Stellar Deployment (PowerShell) ==="
Write-Host "Network: testnet"

if (-not (Get-Command stellar -ErrorAction SilentlyContinue)) {
    throw "stellar CLI is not installed. Install with: cargo install stellar-cli --locked"
}

$keys = stellar keys ls
if ($keys -notmatch "veririsk-signer") {
    Write-Host "Identity 'veririsk-signer' not found. Generating and funding a new testnet identity..."
    stellar keys generate veririsk-signer --fund --secure-store --network testnet
}

stellar keys use veririsk-signer

Push-Location $PSScriptRoot
try {
    Write-Host "Building oracle contract..."
    Push-Location oracle
    cargo build --target wasm32v1-none --release
    $oracleWasm = Join-Path $PSScriptRoot "target/wasm32v1-none/release/veririsk_oracle.wasm"
    Pop-Location

    Write-Host "Building consumer contract..."
    Push-Location consumer
    cargo build --target wasm32v1-none --release
    $consumerWasm = Join-Path $PSScriptRoot "target/wasm32v1-none/release/veririsk_consumer.wasm"
    Pop-Location

    Write-Host "Optimizing WASMs..."
    stellar contract optimize --wasm $oracleWasm
    stellar contract optimize --wasm $consumerWasm

    $oracleWasmOpt = $oracleWasm -replace '\\.wasm$', '.optimized.wasm'
    $consumerWasmOpt = $consumerWasm -replace '\\.wasm$', '.optimized.wasm'

    Write-Host "Deploying VeriRisk Oracle contract..."
    $oracleId = stellar contract deploy --wasm $oracleWasmOpt --source veririsk-signer --network testnet

    Write-Host "Deploying VeriRisk Consumer contract..."
    $consumerId = stellar contract deploy --wasm $consumerWasmOpt --source veririsk-signer --network testnet

    $signerPublic = stellar keys address veririsk-signer

    Write-Host "Initializing Oracle contract..."
    stellar contract invoke --id $oracleId --source veririsk-signer --network testnet -- initialize --admin $signerPublic --oracle_signer $signerPublic

    Write-Host "Initializing Consumer contract..."
    stellar contract invoke --id $consumerId --source veririsk-signer --network testnet -- initialize --admin $signerPublic --oracle_contract $oracleId --risk_threshold 7000

    $deploymentsDir = Join-Path $PSScriptRoot "..\deployments"
    New-Item -ItemType Directory -Path $deploymentsDir -Force | Out-Null

    $ts = [int][double]::Parse((Get-Date -UFormat %s))
    $outFile = Join-Path $deploymentsDir "stellar-testnet-$ts.json"
    $latestFile = Join-Path $deploymentsDir "stellar-testnet-latest.json"

    $payload = [ordered]@{
        network = "stellar-testnet"
        oracle_contract_id = $oracleId
        consumer_contract_id = $consumerId
        deployer_identity = "veririsk-signer"
        deployed_at = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    }

    $payload | ConvertTo-Json -Depth 4 | Set-Content -Encoding UTF8 $outFile
    Copy-Item $outFile $latestFile -Force

    Write-Host "=== Deployment Complete ==="
    Write-Host "STELLAR_ORACLE_CONTRACT_ID=$oracleId"
    Write-Host "STELLAR_CONSUMER_CONTRACT_ID=$consumerId"
    Write-Host "Saved deployment metadata: $outFile"
}
finally {
    Pop-Location
}
