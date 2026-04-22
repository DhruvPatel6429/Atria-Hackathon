#!/usr/bin/env python3
"""Data fetcher for DeFi protocol metrics from multiple sources"""

import requests
import json
from datetime import datetime, timedelta
from typing import Dict, List, Optional
from config import config
from database import SessionLocal, Snapshot, init_db
from protocols import MultiProtocolFetcher
import hashlib
import random


class DataFetcher:
    def __init__(self):
        self.session = requests.Session()
        self.multi_protocol = MultiProtocolFetcher()

    def fetch_coingecko_data(self, token_ids: List[str]) -> Dict:
        """Fetch market data from CoinGecko"""
        try:
            url = "https://api.coingecko.com/api/v3/simple/price"
            params = {
                "ids": ",".join(token_ids),
                "vs_currencies": "usd",
                "include_24hr_vol": "true",
                "include_24hr_change": "true",
            }
            response = self.session.get(url, params=params, timeout=10)
            response.raise_for_status()
            return response.json()
        except Exception as e:
            print(f"CoinGecko API error: {e}")
            return {}

    def fetch_thegraph_uniswap(self, pool_address: str) -> Dict:
        """Fetch Uniswap pool data from TheGraph"""
        # Uniswap V2 subgraph query
        query = """
        query($pool: String!) {
          pair(id: $pool) {
            id
            token0 { symbol }
            token1 { symbol }
            reserve0
            reserve1
            reserveUSD
            volumeUSD
            txCount
          }
        }
        """

        url = "https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v2"
        try:
            response = self.session.post(
                url,
                json={"query": query, "variables": {"pool": pool_address.lower()}},
                timeout=10,
            )
            response.raise_for_status()
            data = response.json()
            return data.get("data", {}).get("pair", {})
        except Exception as e:
            print(f"TheGraph API error: {e}")
            return {}

    def fetch_onchain_data(self, pool_address: str) -> Dict:
        """Return neutral chain metadata during Stellar migration."""
        _ = pool_address
        now = int(datetime.utcnow().timestamp())
        return {
            "ledger_sequence": 0,
            "timestamp": now,
            "fee_charged": None,
        }

    def compute_derived_features(self, raw: dict) -> dict:
        tvl = float(raw.get("tvl", 0))
        r0 = float(raw.get("reserve0", 0))
        r1 = float(raw.get("reserve1", 0))
        vol = float(raw.get("volume_24h", 0))

        return {
            "tvl_pct_change_1h": 0.0,
            "reserve_imbalance": abs(r0 - r1) / max(r0 + r1, 1),
            "volume_tvl_ratio": vol / max(tvl, 1),
            "volatility_24h": 0.02,
            "leverage_ratio": 1.0,
        }

    def fetch_and_store(self, pool_id: str, pool_address: str) -> Optional[str]:
        """Fetch data for a pool and store in database"""
        try:
            # Fetch from multiple sources
            graph_data = self.fetch_thegraph_uniswap(pool_address)
            onchain_data = self.fetch_onchain_data(pool_address)
            market_data = self.fetch_coingecko_data(["ethereum", "usd-coin"])

            # Combine and structure data
            raw_data = {
                "tvl": float(graph_data.get("reserveUSD", 1000000)),
                "reserve0": float(graph_data.get("reserve0", 500000)),
                "reserve1": float(graph_data.get("reserve1", 500000)),
                "volume_24h": float(graph_data.get("volumeUSD", 100000)),
                "oracle_price": 1.0,  # Simplified
                "ledger_sequence": onchain_data.get("ledger_sequence", 0),
            }

            # Compute derived features
            features = self.compute_derived_features(raw_data)

            # Create snapshot
            snapshot_id = hashlib.sha256(
                f"{pool_id}-{datetime.utcnow().isoformat()}".encode()
            ).hexdigest()[:16]

            db = SessionLocal()
            try:
                snapshot = Snapshot(
                    snapshot_id=snapshot_id,
                    pool_id=pool_id,
                    timestamp=datetime.utcnow(),
                    tvl=raw_data["tvl"],
                    reserve0=raw_data["reserve0"],
                    reserve1=raw_data["reserve1"],
                    volume_24h=raw_data["volume_24h"],
                    oracle_price=raw_data["oracle_price"],
                    features=features,
                    source="uniswap_v2",
                )
                db.add(snapshot)
                db.commit()
                db.refresh(snapshot)
                print(f"Stored snapshot {snapshot_id} for pool {pool_id}")
                return snapshot_id
            finally:
                db.close()

        except Exception as e:
            print(f"Error fetching/storing data for {pool_id}: {e}")
            return None

    def fetch_all_protocols(self) -> List[str]:
        """Fetch data from all supported DeFi protocols and store in database"""
        protocols_data = self.multi_protocol.get_all_protocols()
        snapshot_ids = []

        db = SessionLocal()
        try:
            for proto_data in protocols_data:
                # Compute derived features
                features = self.compute_derived_features(proto_data)

                # Add protocol-specific features
                if proto_data["protocol"] in ["Aave V3", "Compound V2"]:
                    features["utilization_rate"] = proto_data.get("utilization_rate", 0)
                    features["supply_apy"] = proto_data.get("supply_apy", 0)
                    features["borrow_apy"] = proto_data.get("borrow_apy", 0)

                # Create snapshot
                snapshot_id = hashlib.sha256(
                    f"{proto_data['pool_id']}-{datetime.utcnow().isoformat()}".encode()
                ).hexdigest()[:16]

                snapshot = Snapshot(
                    snapshot_id=snapshot_id,
                    pool_id=proto_data["pool_id"],
                    timestamp=datetime.utcnow(),
                    tvl=proto_data.get("tvl", 0),
                    reserve0=proto_data.get("reserve0", 0),
                    reserve1=proto_data.get("reserve1", 0),
                    volume_24h=proto_data.get("volume_24h", 0),
                    oracle_price=proto_data.get("price", 1.0),
                    features=features,
                    source=proto_data["protocol"],
                )
                db.add(snapshot)
                snapshot_ids.append(snapshot_id)
                print(f"Stored snapshot for {proto_data['display_name']}")

            db.commit()
            print(
                f"\n✓ Successfully fetched and stored data for {len(protocols_data)} protocols"
            )
            return snapshot_ids
        finally:
            db.close()

    def _get_fetch_count_for_pool(self, pool_id: str, db=None) -> int:
        """
        Get the approximate fetch count based on stored metadata.
        Uses a simple metadata table or count of distinct fetch batches.
        """
        close_db = False
        if db is None:
            db = SessionLocal()
            close_db = True

        try:
            # Check if pool has fetch history in features
            latest_snapshot = (
                db.query(Snapshot)
                .filter(Snapshot.pool_id == pool_id)
                .order_by(Snapshot.timestamp.desc())
                .first()
            )

            if latest_snapshot and latest_snapshot.features:
                return latest_snapshot.features.get("fetch_count", 0)
            return 0
        except Exception:
            return 0
        finally:
            if close_db:
                db.close()

    def _increment_fetch_count(self, pool_id: str, db=None):
        """Increment the fetch count for a pool in the latest snapshot."""
        close_db = False
        if db is None:
            db = SessionLocal()
            close_db = True

        try:
            latest_snapshot = (
                db.query(Snapshot)
                .filter(Snapshot.pool_id == pool_id)
                .order_by(Snapshot.timestamp.desc())
                .first()
            )

            if latest_snapshot:
                features = (
                    dict(latest_snapshot.features) if latest_snapshot.features else {}
                )
                features["fetch_count"] = features.get("fetch_count", 0) + 1
                latest_snapshot.features = features
                db.commit()
                print(
                    f"   📈 {pool_id}: fetch_count incremented to {features['fetch_count']}"
                )
        except Exception as e:
            print(f"Error incrementing fetch count: {e}")
        finally:
            if close_db:
                db.close()

    def generate_synthetic_data(self, pool_id: str, num_samples: int = 300):
        """Legacy method - use generate_predictive_synthetic_data instead"""
        return self.generate_predictive_synthetic_data(pool_id, num_samples)

    def regenerate_synthetic_pools(self):
        """
        Regenerate all synthetic pools with new random data.
        Called when "Fetch Real Data" is clicked to add variation to synthetic pools.

        This ensures:
        - high_risk_pool: Always ends in crash/pre_crash state (high risk)
        - critical_risk_pool: Always in critical state (immediate crash) - ALWAYS HIGH RISK
        - late_crash_pool_*: Progress through states - start normal, become harmful over time
        - Other synthetic pools: Random variation
        """
        import numpy as np

        print("\n" + "=" * 70)
        print("🔄 REGENERATING SYNTHETIC POOLS")
        print("=" * 70)

        # Define synthetic pool configurations
        synthetic_configs = [
            ("synthetic_pool_1", 720, "mixed", False),
            ("synthetic_pool_2", 720, "safe", False),
            ("synthetic_uniswap_v2", 720, "mixed", False),
            ("synthetic_aave_v3", 720, "risky", False),
            ("synthetic_curve", 720, "safe", False),
            # High risk pool - always ends in crash/pre_crash state
            ("high_risk_pool", 720, "crash_prone", True),
            # Critical risk pool - CRITICAL profile, always HIGH risk
            ("critical_risk_pool", 720, "critical", True),
            # Late crash pools - use evolving profile
            ("late_crash_pool_1", 720, "late_crash_evolving", False),
            ("late_crash_pool_2", 720, "late_crash_evolving", False),
            ("late_crash_pool_3", 720, "late_crash_evolving", False),
        ]

        # Get fetch counts for evolving pools BEFORE we delete their data
        # This ensures we know how many times data has been fetched
        fetch_counts = {}
        db = SessionLocal()
        try:
            for pool_id, _, risk_profile, _ in synthetic_configs:
                if risk_profile == "late_crash_evolving":
                    current_count = self._get_fetch_count_for_pool(pool_id, db)
                    # Increment for this fetch
                    fetch_counts[pool_id] = current_count + 1
                    print(
                        f"   📈 {pool_id}: fetch count advancing to {fetch_counts[pool_id]}"
                    )
        finally:
            db.close()

        for (
            pool_id,
            num_samples,
            risk_profile,
            force_current_risk_state,
        ) in synthetic_configs:
            # Pass the pre-computed fetch count for evolving pools
            fetch_count_override = fetch_counts.get(pool_id, None)
            self.generate_predictive_synthetic_data(
                pool_id,
                num_samples,
                risk_profile,
                force_current_risk_state,
                fetch_count_override,
            )

        print("\n" + "=" * 70)
        print("✅ SYNTHETIC POOLS REGENERATED")
        print("=" * 70)

    def generate_predictive_synthetic_data(
        self,
        pool_id: str,
        num_samples: int = 720,
        risk_profile: str = "mixed",
        force_current_risk_state: bool = False,
        fetch_count_override: int = None,
    ):
        """
        Generate synthetic time-series data with realistic crash patterns for predictive modeling.

        This method creates data with:
        - Continuous time-series (hourly snapshots)
        - Realistic crash scenarios (gradual decline, sudden crash, recovery patterns)
        - Multiple risk regimes for diverse training data
        - Option to force current high-risk state for testing

        Args:
            pool_id: Pool identifier
            num_samples: Number of hourly snapshots (default 720 = 30 days)
            risk_profile: 'safe', 'risky', 'mixed', 'crash_prone', 'critical', 'late_crash_evolving'
            force_current_risk_state: If True, ensures pool ends in pre_crash/crash state
            fetch_count_override: Pre-computed fetch count for late_crash_evolving pools
        """
        import numpy as np

        db = SessionLocal()
        try:
            # Clear existing data for this pool
            db.query(Snapshot).filter(Snapshot.pool_id == pool_id).delete()
            db.commit()

            base_time = datetime.utcnow() - timedelta(hours=num_samples)

            # Add variation multiplier for regeneration (random between 0.8 and 1.2)
            variation_multiplier = random.uniform(0.85, 1.15)

            # Initialize TVL trajectory based on risk profile
            # crash_probability is the per-hour probability (as decimal)
            if risk_profile == "safe":
                base_tvl = 2_000_000 * variation_multiplier
                crash_probability = 0.0005  # 0.05% per hour (~3.5% per month)
            elif risk_profile == "risky":
                base_tvl = 800_000 * variation_multiplier
                crash_probability = 0.003  # 0.3% per hour (~20% per month)
            elif risk_profile == "crash_prone":
                base_tvl = 500_000 * variation_multiplier
                crash_probability = 0.008  # 0.8% per hour (~45% per month)
            elif risk_profile == "critical":
                # Critical risk pool - ALWAYS in crash state, very high risk
                # The entire time series should show crash behavior to ensure HIGH risk prediction
                base_tvl = 300_000 * variation_multiplier
                crash_probability = 0.05  # Very high crash probability - increased
            elif risk_profile == "late_crash":
                # Special profile: crashes biased toward later time periods (for test set coverage)
                base_tvl = 750_000 * variation_multiplier
                crash_probability = 0.001  # Lower early crash prob
            elif risk_profile == "late_crash_evolving":
                # Special profile: starts normal, becomes harmful when data is refetched
                # This simulates pools that look fine initially but degrade over time
                base_tvl = 900_000 * variation_multiplier
                crash_probability = 0.0008  # Low initial crash probability
            else:  # mixed
                base_tvl = 1_000_000 * variation_multiplier
                crash_probability = 0.0015  # 0.15% per hour (~10% per month)

            current_tvl = base_tvl
            regime = "normal"  # normal, pre_crash, crash, recovery
            regime_duration = 0
            crash_counter = 0

            # For crash_prone profile with force_current_risk_state,
            # ensure we end in a high-risk state (pre_crash or crash)
            if force_current_risk_state and risk_profile == "crash_prone":
                # Schedule a crash to START at the end of the time series
                # The pre_crash phase will begin 12-24 hours before end and extend to the end
                forced_crash_start = num_samples - random.randint(12, 24)
                # Prevent transition from pre_crash to crash until very end
                forced_crash_end_protection = num_samples - random.randint(3, 8)
            elif force_current_risk_state and risk_profile == "critical":
                # Critical pool: immediately in crash state from the start
                forced_crash_start = 0  # Start in crash immediately
                forced_crash_end_protection = num_samples  # Never recover
            else:
                forced_crash_start = None
                forced_crash_end_protection = None
            
            # For late_crash_evolving at fetch_count >= 2, force crash state at end
            # This ensures pools that have evolved to harmful state show HIGH risk
            force_late_crash_end = False
            if risk_profile == "late_crash_evolving" and fetch_count_override is not None:
                if fetch_count_override >= 2:
                    force_late_crash_end = True
                    # Force crash to start 50-80 hours before end (significant period)
                    forced_crash_start = num_samples - random.randint(50, 80)
                    # Never recover - keep in crash state until end
                    forced_crash_end_protection = num_samples

            # For late_crash profile, schedule crashes in the last 20% of data (test set coverage)
            late_crash_times = []
            if risk_profile == "late_crash":
                test_start = int(num_samples * 0.8)
                # Schedule 2-4 crashes in the test window
                num_late_crashes = random.randint(2, 4)
                crash_spacing = (num_samples - test_start) // (num_late_crashes + 1)
                for c in range(num_late_crashes):
                    crash_hour = (
                        test_start + (c + 1) * crash_spacing + random.randint(-10, 10)
                    )
                    crash_hour = max(
                        test_start, min(crash_hour, num_samples - 30)
                    )  # Keep within bounds
                    late_crash_times.append(crash_hour)
                print(
                    f"   Late crash profile: scheduled crashes at hours {late_crash_times}"
                )

            # For late_crash_evolving profile - calculate based on fetch count
            # The more times data is fetched, the more likely to be in crash state
            # Use fetch_count_override if provided (pre-computed before data was cleared)
            if fetch_count_override is not None:
                fetch_count = fetch_count_override
            else:
                fetch_count = self._get_fetch_count_for_pool(pool_id, db)

            if risk_profile == "late_crash_evolving":
                # Evolution: each fetch increases crash probability
                # Fetch 0 (initial): Completely normal - LOW risk (NEVER crashes)
                # Fetch 1: Slightly elevated - might have minor decline (LOW-MEDIUM risk)
                # Fetch 2+: Harmful - significant crash activity (HIGH risk)
                print(f"   🔄 Late crash evolving {pool_id}: fetch_count={fetch_count}")

                # Fetch 0: Completely stable - no crashes, override crash_probability to 0
                if fetch_count == 0:
                    print(
                        f"   ✅ Initial state: {pool_id} will show as NORMAL (LOW risk)"
                    )
                    crash_probability = 0.0  # FORCE no crashes for initial state
                    # Keep late_crash_times empty - no crashes scheduled
                # Fetch 1: Some risk but not harmful yet - minor volatility
                elif fetch_count == 1:
                    print(
                        f"   ⚠️ First refetch: {pool_id} showing early warning signs (LOW-MEDIUM risk)"
                    )
                    crash_probability = 0.001  # Very low crash probability
                    # Schedule 1-2 minor events near the very end (might not trigger)
                    test_start = int(num_samples * 0.90)  # Only last 10%
                    for c in range(random.randint(1, 2)):
                        crash_hour = test_start + random.randint(
                            0, num_samples - test_start - 20
                        )
                        late_crash_times.append(crash_hour)
                # Fetch 2+: Harmful - force significant crash behavior (HIGH risk)
                else:
                    print(
                        f"   🔴 Fetch #{fetch_count}: {pool_id} becoming HARMFUL (HIGH risk)"
                    )
                    print(
                        f"   ⚠️  Force crash end mode ACTIVE - pool will END in crash state"
                    )
                    evolution_factor = min(
                        fetch_count - 1, 4
                    )  # 0-4 based on fetch count
                    crash_probability = 0.005 + (
                        evolution_factor * 0.003
                    )  # Higher base probability
                    # Schedule multiple crashes with significant presence in recent data
                    test_start = int(
                        num_samples * max(0.5, 0.85 - (fetch_count - 2) * 0.1)
                    )
                    num_late_crashes = min(2 + fetch_count, 6)
                    crash_spacing = (num_samples - test_start) // (num_late_crashes + 1)
                    for c in range(num_late_crashes):
                        crash_hour = (
                            test_start + (c + 1) * crash_spacing + random.randint(-5, 5)
                        )
                        crash_hour = max(test_start, min(crash_hour, num_samples - 15))
                        late_crash_times.append(crash_hour)
                    print(
                        f"   Late crash evolving (fetch #{fetch_count}): crashes at {late_crash_times}"
                    )

            # For critical profile: create data that shows ONGOING DECLINE in RECENT data
            # The key: the model looks at the LAST 48 hours of data to compute features like
            # tvl_change_6h and tvl_change_24h. We need these to show SIGNIFICANT DECLINE.
            # Strategy: Start with a long stable period, then have accelerating decline in the
            # most recent data (last ~100 hours) so the model sees active crashing behavior.
            if risk_profile == "critical":
                regime = "normal"  # Start normal, will switch to crash later
                regime_duration = 0
                crash_counter = 1
                # Start with higher TVL - we'll decline it in the recent data
                # Start at 150% to have room for significant percentage declines
                current_tvl = base_tvl * 1.5
                # Mark when to start the critical decline phase (in the last ~100 hours)
                critical_decline_start = num_samples - 100  # Last ~100 hours

            snapshots = []

            for i in range(num_samples):
                timestamp = base_time + timedelta(hours=i)

                # Force crash at scheduled times for late_crash profile
                if (
                    risk_profile == "late_crash"
                    and i in late_crash_times
                    and regime == "normal"
                ):
                    regime = "pre_crash"
                    regime_duration = random.randint(6, 18)

                # Force crash at scheduled times for late_crash_evolving profile
                if (
                    risk_profile == "late_crash_evolving"
                    and i in late_crash_times
                    and regime == "normal"
                ):
                    regime = "pre_crash"
                    regime_duration = random.randint(8, 20)

                # For critical profile: Show CONTINUOUS DECLINE in RECENT data to predict HIGH risk
                # The model looks at last 48 hours, so we need strong decline in that window
                if risk_profile == "critical":
                    if i < critical_decline_start:
                        # Early period: stable/slight random walk (not declining yet)
                        regime = "normal"
                        change = np.random.normal(
                            0.0005, 0.008
                        )  # Slight upward drift with noise
                        current_tvl *= 1 + change
                        volume_multiplier = random.uniform(0.8, 1.2)
                        reserve_imbalance = random.uniform(0.02, 0.06)
                        volatility = random.uniform(0.01, 0.02)
                    else:
                        # Last ~100 hours: Accelerating decline - this is what model sees
                        hours_into_decline = i - critical_decline_start
                        decline_progress = (
                            hours_into_decline / 100
                        )  # 0 to 1 over decline period

                        if decline_progress < 0.5:
                            # First half of decline: pre_crash phase
                            regime = "pre_crash"
                            # Start with 2% decline, accelerate to 4% per hour
                            base_decline = 0.02 + (decline_progress * 0.04)
                            decline_rate = random.uniform(
                                base_decline * 0.8, base_decline * 1.2
                            )
                            noise = np.random.normal(0, 0.01)
                            current_tvl *= 1 - decline_rate + noise
                            volume_multiplier = random.uniform(2.0, 4.0)
                            reserve_imbalance = random.uniform(0.10, 0.25)
                            volatility = random.uniform(0.06, 0.10)
                        else:
                            # Last half: full crash with very high decline
                            regime = "crash"
                            # 5-10% decline per hour
                            decline_rate = random.uniform(0.05, 0.10)
                            noise = np.random.normal(0, 0.015)
                            current_tvl *= 1 - decline_rate + noise
                            volume_multiplier = random.uniform(5.0, 10.0)
                            reserve_imbalance = random.uniform(0.30, 0.50)
                            volatility = random.uniform(0.15, 0.25)
                            crash_counter = 1
                else:
                    # Force crash state near the end for crash_prone pools
                    if forced_crash_start is not None and i >= forced_crash_start:
                        if regime == "normal":
                            regime = "pre_crash"
                            # Set duration to extend past the end of data
                            regime_duration = (
                                num_samples - i + 10
                            )  # Will never reach 0 before data ends
                        elif regime == "pre_crash" and i >= forced_crash_end_protection:
                            # Optionally transition to crash in the last few hours
                            regime = "crash"
                            regime_duration = num_samples - i + 5

                    # State machine for realistic price dynamics
                    if regime == "normal":
                        # Small random walk
                        change = np.random.normal(0, 0.01)  # 1% std dev
                        current_tvl *= 1 + change

                        # Check for crash trigger (fixed: no extra /100)
                        if random.random() < crash_probability:
                            regime = "pre_crash"
                            regime_duration = random.randint(
                                6, 24
                            )  # 6-24 hours warning

                    elif regime == "pre_crash":
                        # Gradual decline with increasing volatility
                        decline_rate = 0.008 + 0.005 * (
                            1 - min(regime_duration, 24) / 24
                        )  # Accelerating decline
                        noise = np.random.normal(0, 0.02)
                        current_tvl *= 1 - decline_rate + noise

                        regime_duration -= 1
                        # Only transition to crash if not in forced protection period
                        if regime_duration <= 0 and (
                            forced_crash_end_protection is None
                            or i < forced_crash_end_protection
                        ):
                            regime = "crash"
                            regime_duration = random.randint(6, 18)  # Crash duration
                            crash_counter += 1

                    elif regime == "crash":
                        # Sharp decline
                        crash_rate = random.uniform(
                            0.04, 0.10
                        )  # 4-10% per hour (more severe)
                        noise = np.random.normal(0, 0.015)
                        current_tvl *= 1 - crash_rate + noise

                        regime_duration -= 1
                        # For forced pools, don't transition to recovery if we're in the final stretch
                        # Also block recovery for late_crash_evolving pools in forced end mode
                        can_recover = True
                        if forced_crash_start is not None and i >= num_samples - 3:
                            can_recover = False
                        if force_late_crash_end and i >= forced_crash_start:
                            can_recover = False  # Never recover for harmful late crash pools
                        
                        if regime_duration <= 0 and can_recover:
                            regime = "recovery"
                            regime_duration = random.randint(24, 72)  # Recovery period

                    elif regime == "recovery":
                        # Slow recovery
                        recovery_rate = random.uniform(0.002, 0.008)
                        noise = np.random.normal(0, 0.01)
                        current_tvl *= 1 + recovery_rate + noise

                        regime_duration -= 1
                        # For late_crash_evolving harmful pools, transition back to crash not normal
                        if regime_duration <= 0:
                            if force_late_crash_end and i >= forced_crash_start:
                                regime = "pre_crash"
                                regime_duration = random.randint(8, 16)
                            else:
                                regime = "normal"

                # Ensure TVL doesn't go negative or too low
                # For critical pools, allow lower floor since they're always crashing
                # Also allow lower floor for harmful late_crash_evolving pools
                if risk_profile == "critical":
                    current_tvl = max(
                        current_tvl, base_tvl * 0.005
                    )  # 0.5% floor for critical
                elif force_late_crash_end:
                    current_tvl = max(
                        current_tvl, base_tvl * 0.01
                    )  # 1% floor for harmful late crash pools
                else:
                    current_tvl = max(
                        current_tvl, base_tvl * 0.05
                    )  # 5% floor for others
                # Cap TVL growth
                current_tvl = min(current_tvl, base_tvl * 2.0)

                # Generate correlated features based on regime
                # Skip this for critical profile since we set them in the critical block above
                if risk_profile != "critical":
                    if regime == "crash":
                        # High volume during crash (panic selling)
                        volume_multiplier = random.uniform(3.0, 7.0)
                        reserve_imbalance = random.uniform(0.20, 0.50)
                        volatility = random.uniform(0.10, 0.20)
                    elif regime == "pre_crash":
                        # Increasing volume before crash
                        volume_multiplier = random.uniform(1.5, 3.5)
                        reserve_imbalance = random.uniform(0.10, 0.30)
                        volatility = random.uniform(0.05, 0.12)
                    elif regime == "recovery":
                        volume_multiplier = random.uniform(1.0, 2.0)
                        reserve_imbalance = random.uniform(0.05, 0.15)
                        volatility = random.uniform(0.03, 0.06)
                    else:  # normal
                        volume_multiplier = random.uniform(0.8, 1.5)
                        reserve_imbalance = random.uniform(0.02, 0.08)
                        volatility = random.uniform(0.01, 0.03)

                # Generate reserves with imbalance
                total_reserve = current_tvl
                imbalance_direction = 1 if random.random() > 0.5 else -1
                reserve0 = total_reserve * (
                    0.5 + imbalance_direction * reserve_imbalance / 2
                )
                reserve1 = total_reserve - reserve0

                # Volume correlated with TVL and regime
                volume_24h = current_tvl * 0.3 * volume_multiplier

                features = {
                    "tvl_pct_change_1h": 0.0,  # Will be computed by feature engine
                    "reserve_imbalance": abs(reserve0 - reserve1)
                    / max(total_reserve, 1),
                    "volume_tvl_ratio": volume_24h / max(current_tvl, 1),
                    "volatility_24h": volatility,
                    "leverage_ratio": 1.0,
                    "regime": regime,  # For debugging
                    "risk_profile": risk_profile,  # Track the risk profile
                }

                # Store fetch_count in features for late_crash_evolving pools
                if (
                    risk_profile == "late_crash_evolving"
                    and fetch_count_override is not None
                ):
                    features["fetch_count"] = fetch_count_override

                snapshot = Snapshot(
                    snapshot_id=f"synthetic-{pool_id}-{i}",
                    pool_id=pool_id,
                    timestamp=timestamp,
                    tvl=current_tvl,
                    reserve0=reserve0,
                    reserve1=reserve1,
                    volume_24h=volume_24h,
                    oracle_price=1.0,
                    features=features,
                    source="synthetic_predictive",
                )
                snapshots.append(snapshot)

            # Bulk insert
            db.bulk_save_objects(snapshots)
            db.commit()

            # Determine final state
            final_regime = snapshots[-1].features.get("regime", "unknown")

            print(
                f"✓ Generated {num_samples} predictive synthetic snapshots for {pool_id}"
            )
            print(f"  Risk profile: {risk_profile}")
            print(f"  Crash events: {crash_counter}")
            print(f"  Final regime: {final_regime}")
            print(
                f"  TVL range: ${min(s.tvl for s in snapshots):,.0f} - ${max(s.tvl for s in snapshots):,.0f}"
            )

        finally:
            db.close()


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Fetch DeFi data")
    parser.add_argument("--once", action="store_true", help="Run once and exit")
    parser.add_argument(
        "--all-protocols", action="store_true", help="Fetch all protocols"
    )
    parser.add_argument(
        "--synthetic", action="store_true", help="Generate synthetic data"
    )
    parser.add_argument(
        "--predictive", action="store_true", help="Generate predictive synthetic data"
    )
    parser.add_argument(
        "--pool",
        default="0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc",
        help="Pool address",
    )
    args = parser.parse_args()

    # Initialize database
    init_db()

    fetcher = DataFetcher()

    if args.all_protocols:
        print("Fetching data from all DeFi protocols...")
        snapshot_ids = fetcher.fetch_all_protocols()
        print(f"\n✓ Successfully created {len(snapshot_ids)} snapshots")
    elif args.predictive:
        print("Generating predictive synthetic data with crash patterns...")
        print("\n📊 Creating diverse pool profiles for training:")

        # Create pools with different risk profiles
        # Using 'synthetic_' prefix to avoid overwriting real protocol data
        fetcher.generate_predictive_synthetic_data("synthetic_pool_1", 720, "mixed")
        fetcher.generate_predictive_synthetic_data("synthetic_pool_2", 720, "safe")
        fetcher.generate_predictive_synthetic_data("synthetic_uniswap_v2", 720, "mixed")
        fetcher.generate_predictive_synthetic_data("synthetic_aave_v3", 720, "risky")
        fetcher.generate_predictive_synthetic_data("synthetic_curve", 720, "safe")
        # High risk pool with forced current risk state for testing
        fetcher.generate_predictive_synthetic_data(
            "high_risk_pool", 720, "crash_prone", force_current_risk_state=True
        )
        # Critical risk pool - uses 'critical' profile (always in crash state)
        fetcher.generate_predictive_synthetic_data(
            "critical_risk_pool", 720, "critical", force_current_risk_state=True
        )
        # Add late_crash pools to ensure test set has crash events for proper evaluation
        # These start NORMAL initially and become harmful when data is refetched
        fetcher.generate_predictive_synthetic_data(
            "late_crash_pool_1", 720, "late_crash_evolving"
        )
        fetcher.generate_predictive_synthetic_data(
            "late_crash_pool_2", 720, "late_crash_evolving"
        )
        fetcher.generate_predictive_synthetic_data(
            "late_crash_pool_3", 720, "late_crash_evolving"
        )

        print("\n✓ Predictive synthetic data generation complete")
        print("  Run: python model_trainer.py to train the predictive model")
        print("  Note: high_risk_pool is forced to end in crash/pre_crash state")
        print("  Note: critical_risk_pool is ALWAYS in crash state (highest risk)")
        print(
            "  Note: late_crash_pool_* start normal, become harmful when data is refetched"
        )
    elif args.synthetic:
        print("Generating synthetic data...")
        fetcher.generate_predictive_synthetic_data("test_pool_1", 720, "mixed")
        fetcher.generate_predictive_synthetic_data("test_pool_2", 720, "safe")
        print("Synthetic data generation complete")
    else:
        pool_id = "uniswap_v2_usdc_eth"
        print(f"Fetching data for pool {pool_id}...")
        snapshot_id = fetcher.fetch_and_store(pool_id, args.pool)
        if snapshot_id:
            print(f"Success! Snapshot ID: {snapshot_id}")
        else:
            print("Failed to fetch data")
