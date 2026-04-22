#!/usr/bin/env python3
"""Agent monitoring cycle log model."""

from datetime import datetime
from sqlalchemy import Column, DateTime, Integer, String, Text

from database import Base


class AgentCycleLog(Base):
    __tablename__ = "agent_cycle_log"

    id = Column(Integer, primary_key=True, autoincrement=True)
    session_id = Column(String(100), nullable=False, unique=True, index=True)
    started_at = Column(DateTime, default=datetime.utcnow)
    completed_at = Column(DateTime, nullable=True)
    final_summary = Column(Text, nullable=True)
    actions_taken = Column(Text)
    pools_investigated = Column(Text)
    iterations = Column(Integer, default=0)
    total_tokens_used = Column(Integer, default=0)
    status = Column(String(20), default="running")
