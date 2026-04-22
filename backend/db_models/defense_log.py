#!/usr/bin/env python3
"""Defense action log model for Auto-Defense Engine."""

from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Float, Integer, String

from database import Base


class DefenseLog(Base):
    __tablename__ = "defense_log"

    id = Column(Integer, primary_key=True, autoincrement=True)
    pool_id = Column(String(100), nullable=False, index=True)
    risk_score = Column(Float)
    actions_triggered = Column(String)
    tx_hashes = Column(String)
    triggered_at = Column(DateTime, default=datetime.utcnow)
    success = Column(Boolean, default=True)
    error_message = Column(String, nullable=True)
