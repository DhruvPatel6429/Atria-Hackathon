#!/usr/bin/env python3
"""Background scheduler for periodic data fetching and risk updates

Extended for Phase 3 with:
- Automated risk prediction pipeline
- Alert evaluation and generation
- Risk history tracking
- Hourly snapshot collection for time-series analysis
- Historical data seeding support
- Feature computation integration
"""

import time
import logging
import hashlib
from datetime import datetime
from threading import Lock
from apscheduler.schedulers.background import BackgroundScheduler

from data_fetcher import DataFetcher
from protocols import MultiProtocolFetcher
from model_server import PredictiveModelServer as ModelServer
from signer import PayloadSigner
from submit_to_chain import ChainSubmitter
from database import SessionLocal, Snapshot
from config import config

# Phase 1: Time-series imports
from jobs.hourly_snapshot import HourlySnapshotCollector
from features.basic_timeseries import TimeSeriesFeatureEngine

# Phase 3: Risk evaluation imports
from services.risk_evaluator import RiskEvaluator

# ------------------------------------------------------------------
# Logging
# ------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger("scheduler")

# ------------------------------------------------------------------
# Global scheduler reference (for manual trigger)
# ------------------------------------------------------------------
_global_scheduler = None


def set_global_scheduler(scheduler):
    global _global_scheduler
    _global_scheduler = scheduler


def trigger_manual_fetch():
    if _global_scheduler:
        logger.info("📡 Manual fetch requested")
        _global_scheduler.run_post_fetch_pipeline()
    else:
        logger.warning("⚠️ Scheduler not initialized yet")


def trigger_manual_full_pipeline():
    """Run fetch + predict + alert evaluation immediately."""
    if _global_scheduler:
        logger.info("📡 Manual full pipeline requested")
        _global_scheduler.run_post_fetch_pipeline()
    else:
        logger.warning("⚠️ Scheduler not initialized yet")


# ------------------------------------------------------------------
# Scheduler Class
# ------------------------------------------------------------------
class RiskScheduler:
    def __init__(self):
        self.data_fetcher = DataFetcher()
        self.protocol_fetcher = MultiProtocolFetcher(None)  # Real protocol data
        self.model_server = ModelServer()
        self.signer = PayloadSigner()
        self.submitter = ChainSubmitter()

        self.fetch_lock = Lock()
        self.risk_lock = Lock()  # Phase 3: Lock for risk evaluation
        self.scheduler = BackgroundScheduler()
        
        # Phase 1: Time-series components
        self.hourly_collector = HourlySnapshotCollector()
        self.feature_engine = TimeSeriesFeatureEngine()
        self._history_seeded = False
        
        # Phase 3: Risk evaluation component
        self.risk_evaluator = RiskEvaluator()

    # -----------------------------
    # SAFE FETCH (LOCKED)
    # -----------------------------
    def fetch_all_protocols_data(self):
        if not self.fetch_lock.acquire(blocking=False):
            logger.info("⏭️ Fetch already running, skipping")
            return []

        try:
            logger.info("🔄 Fetching protocol data...")
            snapshot_ids = self.data_fetcher.fetch_all_protocols()
            logger.info(f"✅ Fetched {len(snapshot_ids)} protocols")
            
            # Also regenerate synthetic pools to add variation
            logger.info("🔄 Regenerating synthetic pools...")
            self.data_fetcher.regenerate_synthetic_pools()
            
            return snapshot_ids
        except Exception as e:
            logger.error(f"❌ Fetch failed: {e}")
            return []
        finally:
            self.fetch_lock.release()

    def run_post_fetch_pipeline(self):
        """
        Ensure every fetch cycle immediately updates risk predictions and alerts.

        This keeps protocols, threat intel, and proof-of-prediction pages synchronized
        with the latest real snapshot ingestion.
        """
        snapshots = self.fetch_all_protocols_data()
        if not snapshots:
            logger.warning("⚠️ Fetch returned no snapshots; skipping post-fetch prediction pipeline")
            return {
                "snapshots": 0,
                "predictions": 0,
                "alerts": 0,
            }

        predictions = self.predict_and_store_risks()
        alerts = self.evaluate_alerts()

        logger.info(
            f"✅ Post-fetch pipeline complete: snapshots={len(snapshots)}, "
            f"predictions={len(predictions)}, alerts={len(alerts)}"
        )
        return {
            "snapshots": len(snapshots),
            "predictions": len(predictions),
            "alerts": len(alerts),
        }

    # -----------------------------
    # REAL PROTOCOLS FETCH (NEW)
    # -----------------------------
    def fetch_real_protocols_data(self):
        """
        Fetch real protocol data from DeFiLlama every 5 minutes.
        
        This job specifically fetches Aave V3 and Uniswap V3 with real data
        and stores them alongside existing synthetic protocols.
        """
        if not self.fetch_lock.acquire(blocking=False):
            logger.info("⏭️ Real protocol fetch already running, skipping")
            return []

        try:
            logger.info("🟢 Fetching REAL protocol data from DeFiLlama...")
            protocols = self.protocol_fetcher.get_all_protocols()
            logger.info(f"✅ Fetched {len(protocols)} real protocols")

            db = SessionLocal()
            try:
                stored_count = 0
                for proto_data in protocols:
                    pool_id = proto_data.get("pool_id")
                    if not pool_id:
                        continue

                    snapshot_id = hashlib.sha256(
                        f"{pool_id}-{datetime.utcnow().isoformat()}".encode()
                    ).hexdigest()[:16]

                    tvl = float(proto_data.get("tvl", 0) or 0)
                    reserve0 = float(proto_data.get("reserve0", 0) or 0)
                    reserve1 = float(proto_data.get("reserve1", 0) or 0)
                    volume_24h = float(proto_data.get("volume_24h", 0) or 0)
                    oracle_price = float(proto_data.get("price", 1.0) or 1.0)

                    features = {
                        "tvl_pct_change_1h": 0.0,
                        "reserve_imbalance": abs(reserve0 - reserve1) / max(reserve0 + reserve1, 1),
                        "volume_tvl_ratio": volume_24h / max(tvl, 1),
                        "volatility_24h": 0.02,
                        "leverage_ratio": 1.0,
                        "data_source": proto_data.get("data_source", "real_fetch"),
                        "synthetic": proto_data.get("synthetic", False),
                    }

                    snapshot = Snapshot(
                        snapshot_id=snapshot_id,
                        pool_id=pool_id,
                        timestamp=datetime.utcnow(),
                        tvl=tvl,
                        reserve0=reserve0,
                        reserve1=reserve1,
                        volume_24h=volume_24h,
                        oracle_price=oracle_price,
                        features=features,
                        source=proto_data.get("protocol", "unknown"),
                    )
                    db.add(snapshot)
                    stored_count += 1

                db.commit()
                logger.info(f"✅ Stored {stored_count} real protocol snapshots")
            finally:
                db.close()

            # Keep risk + alert state fresh after every real-data fetch.
            predictions = self.predict_and_store_risks()
            alerts = self.evaluate_alerts()
            logger.info(
                f"✅ Real fetch post-processing: predictions={len(predictions)}, alerts={len(alerts)}"
            )

            return protocols
        except Exception as e:
            logger.error(f"❌ Real protocol fetch failed: {e}")
            return []
        finally:
            self.fetch_lock.release()

    # -----------------------------
    # RISK COMPUTATION
    # -----------------------------
    def compute_and_submit_risks(self):
        logger.info("📊 Computing risk scores...")
        db = SessionLocal()

        try:
            pool_ids = [p[0] for p in db.query(Snapshot.pool_id).distinct().all()]
            logger.info(f"Found {len(pool_ids)} pools")

            submitted = 0
            for pool_id in pool_ids:
                try:
                    result = self.model_server.predict_risk(pool_id)
                    if result["risk_score"] >= 30:
                        payload = self.signer.create_payload(
                            pool_id=pool_id,
                            risk_score=result["risk_score"],
                            top_reasons=result["top_reasons"],
                            model_version="xgb_v1",
                            artifact_cid="QmModelArtifact",
                        )
                        signed = self.signer.sign_payload(payload)
                        tx = self.submitter.submit_risk(signed)
                        logger.info(f"✓ {pool_id}: {result['risk_score']} → {tx[:10]}...")
                        submitted += 1
                        time.sleep(2)
                except Exception as e:
                    logger.warning(f"⚠️ Pool {pool_id} failed: {e}")

            logger.info(f"✅ Submitted {submitted} risk updates")
        finally:
            db.close()

    # -----------------------------
    # PHASE 1: HOURLY SNAPSHOT COLLECTION
    # -----------------------------
    def collect_hourly_snapshots(self):
        """
        Hourly time-series data collection job.
        
        Collects snapshots for all protocols and stores in snapshot_history
        table for rolling window feature computation.
        """
        logger.info("=" * 60)
        logger.info(f"🕐 HOURLY SNAPSHOT COLLECTION @ {datetime.utcnow()}")
        logger.info("=" * 60)
        
        try:
            pools = self.hourly_collector.collect_hourly_snapshot()
            logger.info(f"✅ Collected {len(pools)} hourly snapshots")
            return pools
        except Exception as e:
            logger.error(f"❌ Hourly collection failed: {e}")
            return []
    
    def seed_historical_data(self, hours: int = 48):
        """
        Seed historical data for immediate feature computation.
        
        Call this once on startup to enable time-series features
        without waiting for real data accumulation.
        """
        if self._history_seeded:
            logger.info("📊 Historical data already seeded, skipping")
            return 0
        
        logger.info(f"🌱 Seeding {hours} hours of historical data...")
        try:
            records = self.hourly_collector.seed_historical_data(hours=hours)
            self._history_seeded = True
            logger.info(f"✅ Seeded {records} historical records")
            return records
        except Exception as e:
            logger.error(f"❌ Seeding failed: {e}")
            return 0
    
    def compute_timeseries_features(self):
        """
        Compute time-series features for all pools.
        
        This runs after hourly collection to update derived features.
        """
        logger.info("📊 Computing time-series features...")
        
        try:
            pool_ids = self.feature_engine.get_all_pool_ids()
            features_batch = self.feature_engine.compute_features_batch(pool_ids)
            
            # Log summary
            risk_signals_count = 0
            for pool_id, features in features_batch.items():
                signals = features.get_risk_signals()
                if signals:
                    risk_signals_count += len(signals)
                    for sig in signals:
                        logger.warning(
                            f"🚨 {pool_id}: [{sig['severity'].upper()}] {sig['description']}"
                        )
            
            logger.info(f"✅ Computed features for {len(pool_ids)} pools")
            if risk_signals_count > 0:
                logger.warning(f"⚠️ {risk_signals_count} risk signals detected")
            
            return features_batch
        except Exception as e:
            logger.error(f"❌ Feature computation failed: {e}")
            return {}

    # -----------------------------
    # PHASE 3: RISK PREDICTION AND STORAGE
    # -----------------------------
    def predict_and_store_risks(self):
        """
        Phase 3: Predict risk for all pools and store in risk_history.
        
        This job runs every 10 minutes and:
        1. Fetches current data for all pools
        2. Runs model inference with SHAP explanations
        3. Stores results in risk_history table
        """
        if not self.risk_lock.acquire(blocking=False):
            logger.info("⏭️ Risk prediction already running, skipping")
            return []
        
        try:
            logger.info("=" * 60)
            logger.info(f"📊 RISK PREDICTION CYCLE @ {datetime.utcnow()}")
            logger.info("=" * 60)
            
            results = self.risk_evaluator.predict_all_pools()
            
            logger.info(f"✅ Stored {len(results)} risk predictions")
            return results
            
        except Exception as e:
            logger.error(f"❌ Risk prediction failed: {e}")
            return []
        finally:
            self.risk_lock.release()
    
    # -----------------------------
    # PHASE 3: ALERT EVALUATION
    # -----------------------------
    def evaluate_alerts(self):
        """
        Phase 3: Evaluate alert conditions for all pools.
        
        This job runs every 10 minutes and:
        1. Compares current risk with thresholds
        2. Detects risk level escalations
        3. Generates alerts with SHAP explanations
        """
        try:
            logger.info("=" * 60)
            logger.info(f"🔔 ALERT EVALUATION @ {datetime.utcnow()}")
            logger.info("=" * 60)
            
            alerts = self.risk_evaluator.evaluate_all_alerts()
            
            if alerts:
                logger.warning(f"🚨 Generated {len(alerts)} new alerts")
            else:
                logger.info("✅ No new alerts")
            
            return alerts
            
        except Exception as e:
            logger.error(f"❌ Alert evaluation failed: {e}")
            return []

    # -----------------------------
    # FULL CYCLE (Updated for Phase 3)
    # -----------------------------
    def full_update_cycle(self):
        logger.info("=" * 60)
        logger.info(f"🚀 Full cycle start @ {datetime.utcnow()}")
        logger.info("=" * 60)

        # Step 1: Fetch latest data
        self.fetch_all_protocols_data()
        time.sleep(3)
        
        # Step 2: Predict and store risks (Phase 3)
        self.predict_and_store_risks()
        time.sleep(2)
        
        # Step 3: Evaluate alerts (Phase 3)
        self.evaluate_alerts()
        time.sleep(2)
        
        # Step 4: Submit high-risk to chain (original)
        self.compute_and_submit_risks()

        logger.info("=" * 60)
        logger.info("✅ Full cycle complete")
        logger.info("=" * 60)

    # -----------------------------
    # START (NO IMMEDIATE RUN)
    # -----------------------------
    def start(self):
        logger.info("🚀 VeriRisk Scheduler starting (Phase 3)")
        logger.info(f"📜 Stellar Oracle Contract: {config.STELLAR_ORACLE_CONTRACT_ID or 'not-configured'}")
        logger.info(f"🔑 Signer: {self.signer.address}")

        # Data fetching job
        self.scheduler.add_job(
            self.fetch_all_protocols_data,
            "interval",
            minutes=10,
            id="fetch_data",
            replace_existing=True,
        )
        
        # Real protocols fetching job (NEW - every 5 minutes)
        self.scheduler.add_job(
            self.fetch_real_protocols_data,
            "interval",
            minutes=5,
            id="fetch_real_protocols",
            replace_existing=True,
        )

        # Phase 3: Risk prediction job
        self.scheduler.add_job(
            self.predict_and_store_risks,
            "interval",
            minutes=10,
            id="predict_risks",
            replace_existing=True,
        )
        
        # Phase 3: Alert evaluation job
        self.scheduler.add_job(
            self.evaluate_alerts,
            "interval",
            minutes=10,
            id="evaluate_alerts",
            replace_existing=True,
        )

        # Chain submission job (only for high risk)
        self.scheduler.add_job(
            self.compute_and_submit_risks,
            "interval",
            minutes=15,
            id="submit_risks",
            replace_existing=True,
        )

        # Full cycle job
        self.scheduler.add_job(
            self.full_update_cycle,
            "interval",
            minutes=30,
            id="full_cycle",
            replace_existing=True,
        )
        
        # Phase 1: Hourly snapshot collection job
        self.scheduler.add_job(
            self.collect_hourly_snapshots,
            "cron",
            minute=0,  # Run at the start of every hour
            id="hourly_snapshot_collector",
            replace_existing=True,
        )
        
        # Phase 1: Feature computation after hourly collection
        self.scheduler.add_job(
            self.compute_timeseries_features,
            "cron",
            minute=5,  # Run 5 minutes after hourly collection
            id="timeseries_feature_computation",
            replace_existing=True,
        )

        from auto_defense import run_auto_defense_cycle

        self.scheduler.add_job(
            run_auto_defense_cycle,
            "interval",
            minutes=5,
            id="auto_defense_cycle",
            replace_existing=True,
            misfire_grace_time=60,
        )

        self.scheduler.start()
        logger.info("✅ Scheduler started")
        logger.info("   Jobs scheduled:")
        logger.info("   - fetch_data: every 10 minutes")
        logger.info("   - fetch_real_protocols: every 5 minutes (NEW - DeFiLlama)")
        logger.info("   - predict_risks: every 10 minutes (Phase 3)")
        logger.info("   - evaluate_alerts: every 10 minutes (Phase 3)")
        logger.info("   - submit_risks: every 15 minutes")
        logger.info("   - full_cycle: every 30 minutes")
        logger.info("   - hourly_snapshot_collector: every hour (at :00)")
        logger.info("   - timeseries_feature_computation: every hour (at :05)")
        logger.info("   - auto_defense_cycle: every 5 minutes")

    def stop(self):
        self.scheduler.shutdown()
        logger.info("🛑 Scheduler stopped")
