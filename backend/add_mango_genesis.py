#!/usr/bin/env python3
"""Add Mango Markets genesis entry to prediction proofs table"""

import sys
import os
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from database import SessionLocal, PredictionProof
from datetime import datetime

def add_mango_genesis():
    """Add Mango Markets genesis demo entry"""
    db = SessionLocal()
    try:
        # Check if genesis entry already exists
        existing = db.query(PredictionProof).filter(
            PredictionProof.pool_id == "mango-markets",
            PredictionProof.is_genesis_demo == True
        ).first()
        
        if existing:
            print("Mango Markets genesis entry already exists")
            return
        
        # Create genesis entry
        genesis_proof = PredictionProof(
            pool_id="mango-markets",
            risk_score=92.5,
            risk_level="HIGH",
            tx_hash="0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
            explorer_url="https://stellar.expert/explorer/testnet/tx/0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef",
            submitted_at=datetime(2022, 10, 11, 15, 30, 0),  # Oct 11, 2022 - before Mango collapse
            ledger_sequence=12345678,
            prediction_horizon_hours=24,
            outcome="VALIDATED",
            prediction_accuracy_note="Historical reconstruction - Correctly predicted Mango Markets exploit and $114M loss",
            tvl_at_prediction=114000000,  # $114M TVL before collapse
            tvl_at_outcome=0,  # TVL went to 0 after exploit
            tvl_change_percentage=-100.0,
            is_genesis_demo=True,
            demo_note="Historical reconstruction - Oct 2022 Mango Markets exploit"
        )
        
        db.add(genesis_proof)
        db.commit()
        
        print("Successfully added Mango Markets genesis entry")
        print(f"Pool ID: {genesis_proof.pool_id}")
        print(f"Risk Score: {genesis_proof.risk_score}")
        print(f"Submitted At: {genesis_proof.submitted_at}")
        print(f"Outcome: {genesis_proof.outcome}")
        print(f"TVL Change: {genesis_proof.tvl_change_percentage}%")
        
    except Exception as e:
        print(f"Error adding genesis entry: {e}")
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    add_mango_genesis()
