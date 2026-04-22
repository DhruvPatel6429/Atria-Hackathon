# VeriRisk API Reference (Stellar)

## Key Field Conventions

- `tx_hash`: transaction hash string
- `explorer_url`: Stellar explorer link
- `ledger_sequence`: Stellar ledger number
- `chain_network`: `stellar-testnet`

## Endpoints

### GET /health

Returns service readiness and data freshness.

### POST /push_chain

Runs infer + sign + submit flow.

Response example:

```json
{
  "success": true,
  "pool_id": "protocol_a",
  "risk_score": 78.2,
  "tx_hash": "d6c8...",
  "explorer_url": "https://stellar.expert/explorer/testnet/tx/d6c8..."
}
```

### GET /api/proof-stats

```json
{
  "committed": 42,
  "submitted": 40,
  "validated": 21,
  "source": "real"
}
```

### GET /api/predictions-for-submission

```json
{
  "unsubmitted": [],
  "submitted": [
    {
      "id": 1,
      "pool_id": "protocol_a",
      "risk_score": 82.1,
      "tx_hash": "aabb...",
      "ledger_sequence": 123456,
      "explorer_url": "https://stellar.expert/explorer/testnet/tx/aabb...",
      "chain_status": "CONFIRMED",
      "chain_network": "stellar-testnet"
    }
  ],
  "total_unsubmitted": 0,
  "total_submitted": 1
}
```

### POST /api/submit-predictions

```json
{
  "status": "success",
  "submitted_count": 3,
  "failed_count": 0,
  "submissions": [
    {
      "pool_id": "protocol_a",
      "tx_hash": "ffee...",
      "explorer_url": "https://stellar.expert/explorer/testnet/tx/ffee..."
    }
  ]
}
```

### POST /api/emergency-pause

```json
{
  "success": true,
  "pool_id": "protocol_a",
  "risk_score": 88,
  "tx_hash": "1122...",
  "explorer_url": "https://stellar.expert/explorer/testnet/tx/1122...",
  "ledger_sequence": 987654
}
```
