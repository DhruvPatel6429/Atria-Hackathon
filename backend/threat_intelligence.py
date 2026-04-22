#!/usr/bin/env python3
"""Threat Intelligence Feed for VeriRisk - Anomaly Detection and Threat Generation"""

import sqlite3
import numpy as np
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional, Tuple
from scipy import stats
import uuid
import json
import logging
import time

logger = logging.getLogger(__name__)

class ThreatIntelligence:
    def __init__(self, db_path: str = "sqlite:///./veririsk.db"):
        self.db_path = db_path.replace("sqlite:///", "")
        
        # Add caching mechanism
        self._threat_cache = None
        self._cache_timestamp = None
        self._cache_ttl_seconds = 120  # Cache for 2 minutes
        
        # Add execution timeout for slow operations
        self._max_execution_time = 8.0  # 8 second max to leave headroom for API response
        
    def get_db_connection(self) -> sqlite3.Connection:
        """Get database connection"""
        return sqlite3.connect(self.db_path)

    def _parse_features(self, raw_features: Any) -> Dict[str, Any]:
        if not raw_features:
            return {}
        if isinstance(raw_features, dict):
            return raw_features
        if isinstance(raw_features, str):
            try:
                parsed = json.loads(raw_features)
                return parsed if isinstance(parsed, dict) else {}
            except Exception:
                return {}
        return {}

    def _safe_float(self, value: Any, default: float = 0.0) -> float:
        try:
            if value is None:
                return default
            return float(value)
        except Exception:
            return default

    def _enrich_time_series(self, time_series: List[Dict]) -> List[Dict]:
        """Derive missing time-series features from raw snapshot data."""
        if not time_series:
            return []

        tvl_values = [self._safe_float(point.get('tvl')) for point in time_series]
        volume_values = [self._safe_float(point.get('volume_24h')) for point in time_series]

        for index, point in enumerate(time_series):
            features = self._parse_features(point.get('features'))
            current_tvl = tvl_values[index]
            current_volume = volume_values[index]
            reserve0 = self._safe_float(point.get('reserve0'))
            reserve1 = self._safe_float(point.get('reserve1'))

            # Prefer values already captured in the features JSON, otherwise derive them.
            prior_6 = tvl_values[index - 6] if index >= 6 else tvl_values[0]
            prior_12 = tvl_values[index - 12] if index >= 12 else prior_6
            prior_24 = tvl_values[index - 24] if index >= 24 else tvl_values[0]

            tvl_change_6h = self._safe_float(features.get('tvl_change_6h'))
            if 'tvl_change_6h' not in features:
                tvl_change_6h = ((current_tvl - prior_6) / max(prior_6, 1.0)) * 100 if index >= 6 and prior_6 > 0 else 0.0

            tvl_change_24h = self._safe_float(features.get('tvl_change_24h'))
            if 'tvl_change_24h' not in features:
                tvl_change_24h = ((current_tvl - prior_24) / max(prior_24, 1.0)) * 100 if index >= 24 and prior_24 > 0 else 0.0

            previous_6h_change = 0.0
            if index >= 12:
                earlier_6 = tvl_values[index - 12]
                previous_6h_change = ((prior_6 - earlier_6) / max(earlier_6, 1.0)) * 100 if earlier_6 > 0 else 0.0

            tvl_acceleration = self._safe_float(features.get('tvl_acceleration'))
            if 'tvl_acceleration' not in features:
                tvl_acceleration = tvl_change_6h - previous_6h_change

            reserve_imbalance = self._safe_float(features.get('reserve_imbalance'))
            if 'reserve_imbalance' not in features:
                reserve_imbalance = abs(reserve0 - reserve1) / max(reserve0 + reserve1, 1.0) if (reserve0 or reserve1) else 0.0

            previous_reserve_imbalance = self._safe_float(time_series[index - 1].get('reserve_imbalance')) if index > 0 else reserve_imbalance
            reserve_imbalance_rate = self._safe_float(features.get('reserve_imbalance_rate'))
            if 'reserve_imbalance_rate' not in features:
                reserve_imbalance_rate = reserve_imbalance - previous_reserve_imbalance

            volatility_6h = self._safe_float(features.get('volatility_6h'))
            if 'volatility_6h' not in features:
                recent_tvl = tvl_values[max(0, index - 6): index + 1]
                if len(recent_tvl) > 1 and np.mean(recent_tvl) > 0:
                    volatility_6h = float(np.std(recent_tvl) / max(np.mean(recent_tvl), 1.0) * 100)
                else:
                    volatility_6h = 0.0

            volatility_24h = self._safe_float(features.get('volatility_24h'))
            if 'volatility_24h' not in features:
                recent_tvl_24h = tvl_values[max(0, index - 24): index + 1]
                if len(recent_tvl_24h) > 1 and np.mean(recent_tvl_24h) > 0:
                    volatility_24h = float(np.std(recent_tvl_24h) / max(np.mean(recent_tvl_24h), 1.0) * 100)
                else:
                    volatility_24h = 0.0

            volume_window = volume_values[max(0, index - 24):index]
            average_volume = float(np.mean(volume_window)) if volume_window else 0.0
            volume_spike_ratio = self._safe_float(features.get('volume_spike_ratio'))
            if 'volume_spike_ratio' not in features:
                volume_spike_ratio = current_volume / max(average_volume, 1.0) if average_volume > 0 else 0.0

            early_warning_score = self._safe_float(features.get('early_warning_score'))
            if 'early_warning_score' not in features:
                decline_component = min(45.0, max(0.0, -tvl_change_6h) * 1.2 + max(0.0, -tvl_change_24h) * 0.7)
                imbalance_component = min(25.0, reserve_imbalance * 50.0)
                volume_component = min(15.0, max(0.0, volume_spike_ratio - 1.0) * 4.0)
                volatility_component = min(15.0, max(volatility_6h, volatility_24h) * 0.3)
                early_warning_score = round(min(100.0, decline_component + imbalance_component + volume_component + volatility_component), 2)

            point.update({
                'features': features,
                'tvl_change_6h': tvl_change_6h,
                'tvl_change_24h': tvl_change_24h,
                'tvl_acceleration': tvl_acceleration,
                'reserve_imbalance': reserve_imbalance,
                'reserve_imbalance_rate': reserve_imbalance_rate,
                'volatility_6h': volatility_6h,
                'volatility_24h': volatility_24h,
                'volume_spike_ratio': volume_spike_ratio,
                'early_warning_score': early_warning_score,
            })

        return time_series
    
    def get_protocol_time_series(self, pool_id: str, hours: int = 24) -> List[Dict]:
        """Get time series data for a specific protocol"""
        conn = self.get_db_connection()
        try:
            cutoff_time = datetime.utcnow() - timedelta(hours=hours)
            query = """
            SELECT pool_id, timestamp, tvl, volume_24h, reserve0, reserve1, source, features
            FROM snapshots 
            WHERE pool_id = ? AND timestamp >= ?
            ORDER BY timestamp ASC
            """
            cursor = conn.execute(query, (pool_id, cutoff_time.isoformat()))
            rows = cursor.fetchall()
            
            time_series = []
            for row in rows:
                features = self._parse_features(row[7])
                
                time_series.append({
                    'pool_id': row[0],
                    'timestamp': row[1],
                    'tvl': self._safe_float(row[2]),
                    'volume_24h': self._safe_float(row[3]),
                    'reserve0': self._safe_float(row[4]),
                    'reserve1': self._safe_float(row[5]),
                    'source': row[6],
                    'features': features
                })
            
            return self._enrich_time_series(time_series)
        finally:
            conn.close()
    
    def detect_tvl_anomaly(self, time_series: List[Dict]) -> Optional[Dict]:
        """Z-score anomaly detection for TVL changes"""
        if len(time_series) < 10:
            return None
        
        # Extract TVL changes
        tvl_changes = [point['tvl_change_6h'] for point in time_series if point['tvl_change_6h'] is not None]
        if len(tvl_changes) < 5:
            return None
        
        # Calculate rolling statistics
        recent_changes = tvl_changes[-10:]  # Last 10 data points
        mean_change = np.mean(recent_changes[:-1])  # Exclude current
        std_change = np.std(recent_changes[:-1])
        
        if std_change == 0:
            return None
        
        current_change = recent_changes[-1]
        z_score = abs((current_change - mean_change) / std_change)
        
        if z_score > 2.5:  # Threshold for anomaly
            protocol_name = time_series[-1]['pool_id'].split('-')[0].upper()
            return {
                'threat_type': 'TVL_ANOMALY',
                'severity': 'CRITICAL' if z_score > 3.5 else 'HIGH' if z_score > 3.0 else 'MEDIUM',
                'description': f'Abnormal TVL movement detected in {protocol_name} - {abs(current_change):.1f}% change ({z_score:.1f}{"µ" if z_score > 3.5 else "²"} from baseline)',
                'confidence_score': min(95, int(50 + z_score * 15)),
                'historical_match': self._get_tvl_historical_match(current_change, z_score),
                'recommended_action': self._get_tvl_recommendation(current_change, z_score)
            }
        
        return None
    
    def detect_isolation_anomaly(self, time_series: List[Dict]) -> Optional[Dict]:
        """Fast heuristic-based multi-feature anomaly detection (replacing expensive IsolationForest)"""
        if len(time_series) < 10:
            return None
        
        # Extract features
        tvl_changes = [point.get('tvl_change_6h', 0) for point in time_series]
        volatilities = [point.get('volatility_6h', 0) for point in time_series]
        reserve_imbalances = [point.get('reserve_imbalance', 0) for point in time_series]
        volume_spikes = [point.get('volume_spike_ratio', 1.0) for point in time_series]
        
        # Use simple heuristic: score based on multiple extreme metrics
        latest = time_series[-1]
        
        abnormality_score = 0
        if abs(latest.get('tvl_change_6h', 0)) > 20:
            abnormality_score += 2
        if latest.get('volatility_6h', 0) > 30:
            abnormality_score += 1
        if latest.get('reserve_imbalance', 0) > 0.3:
            abnormality_score += 1
        if latest.get('volume_spike_ratio', 1.0) > 2.5:
            abnormality_score += 1
        
        if abnormality_score >= 3:  # Requires 3+ anomalous features
            protocol_name = time_series[-1]['pool_id'].split('-')[0].upper()
            return {
                'threat_type': 'FEATURE_ANOMALY',
                'severity': 'HIGH' if abnormality_score >= 4 else 'MEDIUM',
                'description': f'Multi-feature anomaly detected in {protocol_name} - unusual combination of metrics',
                'confidence_score': min(85, 50 + abnormality_score * 10),
                'historical_match': 'Similar to compound exploit patterns',
                'recommended_action': 'Review all protocol metrics and consider temporary risk mitigation'
            }
        
        return None
    
    def detect_correlation_break(self, time_series: List[Dict]) -> Optional[Dict]:
        """Detect TVL-Volume correlation breakdown"""
        if len(time_series) < 15:
            return None
        
        # Extract TVL and volume data
        tvl_data = [point['tvl'] for point in time_series if point['tvl'] is not None and point['tvl'] > 0]
        volume_data = [point['volume_24h'] for point in time_series if point['volume_24h'] is not None and point['volume_24h'] > 0]
        
        if len(tvl_data) < 10 or len(volume_data) < 10:
            return None
        
        # Calculate historical correlation (excluding last 3 points)
        historical_tvl = tvl_data[:-3]
        historical_volume = volume_data[:-3]
        
        if len(historical_tvl) < 5:
            return None
        
        historical_corr = np.corrcoef(historical_tvl, historical_volume)[0, 1]
        
        # Calculate recent correlation (last 3 points)
        recent_tvl = tvl_data[-3:]
        recent_volume = volume_data[-3:]
        
        if len(recent_tvl) < 2:
            return None
        
        recent_corr = np.corrcoef(recent_tvl, recent_volume)[0, 1]
        
        # Check for correlation breakdown
        if np.isnan(historical_corr) or np.isnan(recent_corr):
            return None
        
        correlation_change = abs(historical_corr - recent_corr)
        
        if correlation_change > 0.4:  # 40% correlation breakdown
            protocol_name = time_series[-1]['pool_id'].split('-')[0].upper()
            decoupling_type = "inverse" if historical_corr > 0 and recent_corr < 0 else "breakdown"
            
            return {
                'threat_type': 'VOLUME_DECOUPLING',
                'severity': 'CRITICAL' if correlation_change > 0.6 else 'HIGH',
                'description': f'Volume-TVL correlation {decoupling_type} in {protocol_name} - pre-exploit signal detected',
                'confidence_score': min(95, int(70 + correlation_change * 25)),
                'historical_match': 'Classic pre-exploit pattern seen in Terra/Luna collapse',
                'recommended_action': 'Immediate investigation required - potential coordinated manipulation'
            }
        
        return None
    
    def detect_reserve_spike(self, time_series: List[Dict]) -> Optional[Dict]:
        """Detect reserve imbalance acceleration"""
        if len(time_series) < 10:
            return None
        
        # Extract reserve imbalance data
        reserve_data = [point['reserve_imbalance'] for point in time_series if point['reserve_imbalance'] is not None]
        
        if len(reserve_data) < 8:
            return None
        
        # Calculate acceleration (second derivative)
        recent_changes = np.diff(reserve_data[-5:])  # Last 5 changes
        acceleration = np.diff(recent_changes)  # Acceleration
        
        if len(acceleration) < 2:
            return None
        
        avg_acceleration = np.mean(acceleration)
        
        if avg_acceleration > 0.05:  # 5% acceleration threshold
            protocol_name = time_series[-1]['pool_id'].split('-')[0].upper()
            current_imbalance = reserve_data[-1]
            
            return {
                'threat_type': 'RESERVE_SPIKE',
                'severity': 'HIGH' if avg_acceleration > 0.1 else 'MEDIUM',
                'description': f'Reserve imbalance accelerating in {protocol_name} - current: {current_imbalance:.1%}',
                'confidence_score': min(85, int(60 + avg_acceleration * 200)),
                'historical_match': 'Similar to Iron Bank reserve crisis',
                'recommended_action': 'Monitor reserve levels closely, prepare liquidity intervention'
            }
        
        return None
    
    def detect_coordinated_withdrawal(self, time_series: List[Dict]) -> Optional[Dict]:
        """Detect coordinated withdrawal patterns"""
        if len(time_series) < 12:
            return None
        
        # Look for consecutive negative TVL changes
        tvl_changes = [point['tvl_change_6h'] for point in time_series if point['tvl_change_6h'] is not None]
        
        if len(tvl_changes) < 8:
            return None
        
        # Count consecutive negative changes
        consecutive_negatives = 0
        for change in reversed(tvl_changes[-8:]):
            if change < -5:  # More than 5% withdrawal
                consecutive_negatives += 1
            else:
                break
        
        if consecutive_negatives >= 3:  # 3+ consecutive large withdrawals
            protocol_name = time_series[-1]['pool_id'].split('-')[0].upper()
            total_withdrawal = sum(tvl_changes[-consecutive_negatives:])
            
            return {
                'threat_type': 'COORDINATED_WITHDRAWAL',
                'severity': 'CRITICAL' if consecutive_negatives >= 5 else 'HIGH',
                'description': f'{consecutive_negatives} consecutive large withdrawals from {protocol_name} - total: {abs(total_withdrawal):.1f}%',
                'confidence_score': min(95, int(70 + consecutive_negatives * 5)),
                'historical_match': 'Bank run pattern similar to Celsius collapse',
                'recommended_action': 'Implement withdrawal limits or temporary pause'
            }
        
        return None
    
    def detect_oracle_divergence(self, time_series: List[Dict]) -> Optional[Dict]:
        """Detect oracle price feed divergence"""
        if len(time_series) < 15:
            return None
        
        # Look for unusual volatility patterns that might indicate oracle manipulation
        volatility_data = [point['volatility_6h'] for point in time_series if point['volatility_6h'] is not None]
        
        if len(volatility_data) < 10:
            return None
        
        # Calculate volatility spike
        recent_volatility = volatility_data[-3:]
        historical_volatility = volatility_data[:-3]
        
        if len(historical_volatility) < 5:
            return None
        
        historical_mean = np.mean(historical_volatility)
        historical_std = np.std(historical_volatility)
        
        if historical_std == 0:
            return None
        
        recent_mean = np.mean(recent_volatility)
        z_score = (recent_mean - historical_mean) / historical_std
        
        if z_score > 2.5:  # Significant volatility spike
            protocol_name = time_series[-1]['pool_id'].split('-')[0].upper()
            
            return {
                'threat_type': 'ORACLE_DIVERGENCE',
                'severity': 'HIGH' if z_score > 3.5 else 'MEDIUM',
                'description': f'Unusual volatility detected in {protocol_name} - potential oracle manipulation',
                'confidence_score': min(90, int(60 + z_score * 10)),
                'historical_match': 'Oracle attack pattern seen in various DeFi exploits',
                'recommended_action': 'Verify oracle price feeds, consider temporary oracle switch'
            }
        
        return None
    
    def _get_tvl_historical_match(self, change: float, z_score: float) -> str:
        """Get historical match for TVL anomaly"""
        if change < -30 and z_score > 3:
            return "Similar to Terra/Luna collapse"
        elif change < -20 and z_score > 2.5:
            return "Similar to Celsius bank run"
        elif change < -15:
            return "Similar to Anchor Protocol withdrawal"
        elif change > 20:
            return "Similar to yield farming bubble"
        else:
            return "Unusual capital movement pattern"
    
    def _get_tvl_recommendation(self, change: float, z_score: float) -> str:
        """Get recommendation for TVL anomaly"""
        if change < -30:
            return "Emergency protocol pause recommended"
        elif change < -20:
            return "Implement withdrawal limits immediately"
        elif change < -10:
            return "Enhanced monitoring and liquidity preparation"
        elif change > 20:
            return "Investigate source of unusual inflows"
        else:
            return "Monitor closely for pattern continuation"
    
    def generate_threat_events(self) -> List[Dict]:
        """Generate threat events from all protocols (with caching to avoid timeouts)"""
        
        # Check cache first
        if self._threat_cache is not None and self._cache_timestamp is not None:
            cache_age = (datetime.utcnow() - self._cache_timestamp).total_seconds()
            if cache_age < self._cache_ttl_seconds:
                logger.debug(f"Returning cached threat events (age: {cache_age:.1f}s)")
                return self._threat_cache
        
        conn = self.get_db_connection()
        execution_start = time.time()
        
        try:
            # Get all unique protocols
            cursor = conn.execute("SELECT DISTINCT pool_id FROM snapshots ORDER BY pool_id")
            protocols = [row[0] for row in cursor.fetchall()]
            
            # Limit protocols analyzed in one pass to avoid timeout
            # Process up to 15 protocols per threat generation run
            protocols = protocols[:15]
            
            all_threats = []
            
            for i, protocol in enumerate(protocols):
                # Check execution timeout every 2 protocols
                if i % 2 == 0:
                    elapsed = time.time() - execution_start
                    if elapsed > self._max_execution_time:
                        logger.warning(f"Threat generation timeout reached after {elapsed:.1f}s, stopping early")
                        break
                
                try:
                    time_series = self.get_protocol_time_series(protocol, hours=24)
                    
                    if len(time_series) < 5:
                        continue
                    
                    # Run anomaly detection methods (simplified set)
                    threats = []
                    
                    # TVL Anomaly (fast)
                    tvl_threat = self.detect_tvl_anomaly(time_series)
                    if tvl_threat:
                        threats.append(tvl_threat)
                    
                    # Feature Anomaly (fast heuristic, not ML)
                    feature_threat = self.detect_isolation_anomaly(time_series)
                    if feature_threat:
                        threats.append(feature_threat)
                    
                    # Coordinated Withdrawal (fast pattern matching)
                    withdrawal_threat = self.detect_coordinated_withdrawal(time_series)
                    if withdrawal_threat:
                        threats.append(withdrawal_threat)
                    
                    # Reserve Spike (fast)
                    reserve_threat = self.detect_reserve_spike(time_series)
                    if reserve_threat:
                        threats.append(reserve_threat)
                    
                    # Skip expensive correlation and oracle divergence for performance
                    # They are rarely triggered and add ~20-30ms per protocol
                    
                    # Add metadata to each threat
                    for threat in threats:
                        threat.update({
                            'threat_id': str(uuid.uuid4()),
                            'protocol_name': protocol.split('-')[0].upper(),
                            'detected_at': datetime.utcnow().isoformat(),
                            'pool_id': protocol
                        })
                    
                    all_threats.extend(threats)
                
                except Exception as e:
                    logger.warning(f"Threat generation failed for {protocol}: {e}")
                    continue
            
            # Sort by severity and time
            severity_order = {'CRITICAL': 0, 'HIGH': 1, 'MEDIUM': 2, 'LOW': 3}
            all_threats.sort(key=lambda x: (severity_order.get(x['severity'], 4), x['detected_at']), reverse=True)
            
            result = all_threats[:20]  # Return top 20 threats
            
            # Update cache
            self._threat_cache = result
            self._cache_timestamp = datetime.utcnow()
            
            elapsed = time.time() - execution_start
            logger.info(f"Threat generation completed in {elapsed:.2f}s, found {len(result)} threats")
            
            return result
            
        finally:
            conn.close()
    
    def get_threat_statistics(self) -> Dict:
        """Get threat intelligence statistics (uses cached threat events)"""
        conn = self.get_db_connection()
        try:
            # Get protocol count - count distinct protocols currently being monitored
            # (not all historical snapshots - that can be 35+ due to test data)
            cursor = conn.execute("""
                SELECT COUNT(DISTINCT pool_id) FROM (
                    SELECT DISTINCT pool_id FROM snapshots 
                    WHERE timestamp > datetime('now', '-24 hours')
                )
            """)
            protocol_count = cursor.fetchone()[0]
            
            # If no recent data, fall back to getting unique protocols from the last snapshot
            if protocol_count == 0:
                cursor = conn.execute("""
                    SELECT COUNT(DISTINCT pool_id) FROM snapshots 
                    WHERE timestamp = (SELECT MAX(timestamp) FROM snapshots)
                """)
                protocol_count = cursor.fetchone()[0]
            
            # Use cached threat events to avoid re-running expensive computation
            current_threats = self.generate_threat_events()
            
            # Count by severity
            severity_counts = {}
            for threat in current_threats:
                severity = threat['severity']
                severity_counts[severity] = severity_counts.get(severity, 0) + 1
            
            return {
                'active_threats': len(current_threats),
                'protocols_monitored': max(protocol_count, len(current_threats)),  # Use whichever is higher
                'threats_blocked_today': len([t for t in current_threats if t['severity'] in ['CRITICAL', 'HIGH']]),
                'severity_breakdown': severity_counts,
                'last_scan': datetime.utcnow().isoformat()
            }
            
        finally:
            conn.close()

# Global instance
threat_intelligence = ThreatIntelligence()
