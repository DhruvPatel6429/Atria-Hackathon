import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import { motion } from 'framer-motion';
import Link from 'next/link';
import axios from 'axios';
import { ArrowLeft, ExternalLink, RefreshCw, Clock, AlertTriangle, Brain, Info, Pause } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import SHAPModal from '../../components/SHAPModal';
import RiskGaugeAnimated from '../../components/RiskGaugeAnimated';
import SHAPExplanationPanel from '../../components/SHAPExplanationPanel';
import HealthBreakdown from '../../components/HealthBreakdown';
import ExplainabilityCard from '../../components/ExplainabilityCard';
import RiskAnalysisCard from '../../components/RiskAnalysisCard';
import ConfidenceBadge from '../../components/ConfidenceBadge';
import ModelTransparencyPanel from '../../components/ModelTransparencyPanel';
import RiskTimelineChart from '../../components/RiskTimelineChart';
import FeatureSnapshotPanel from '../../components/FeatureSnapshotPanel';
import AlertFeed from '../../components/AlertFeed';
import LoadingSkeleton from '../../components/LoadingSkeleton';
import ErrorFallback from '../../components/ErrorFallback';
import TimeToFailure from '../../components/TimeToFailure';
import AutoDefensePanel from '../../components/AutoDefensePanel';
import { formatDistanceToNow } from 'date-fns';

export default function ProtocolDetail() {
  const router = useRouter();
  const { pool_id } = router.query;
  const [riskData, setRiskData] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [protocol, setProtocol] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPredicting, setIsPredicting] = useState(false);
  const [isPausing, setIsPausing] = useState(false);
  const [isUnpausing, setIsUnpausing] = useState(false);
  const [showPauseModal, setShowPauseModal] = useState(false);
  const [showUnpauseModal, setShowUnpauseModal] = useState(false);
  const [pauseResult, setPauseResult] = useState<any>(null);
  const [pauseError, setPauseError] = useState<string | null>(null);
  const [poolPaused, setPoolPaused] = useState(false);
  const [narrativeData, setNarrativeData] = useState<any>(null);
  const [showSHAPModal, setShowSHAPModal] = useState(false);

  const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || 'http://localhost:8001';

  const fetchData = async () => {
    if (!pool_id) return;

    try {
      setError(null);
      const [riskRes, historyRes, alertsRes, protocolsRes, pauseRes, narrativeRes] = await Promise.all([
        axios.get(`${API_URL}/api/risk/latest/${encodeURIComponent(pool_id as string)}`).catch(() => null),
        axios.get(`${API_URL}/api/risk/history/${encodeURIComponent(pool_id as string)}?hours=48`).catch(() => ({ data: { records: [] } })),
        axios.get(`${API_URL}/api/risk/alerts?pool_id=${encodeURIComponent(pool_id as string)}`).catch(() => ({ data: { alerts: [] } })),
        axios.get(`${API_URL}/api/protocols`).catch(() => ({ data: [] })),
        axios.get(`${API_URL}/api/pool-pause-status/${encodeURIComponent(pool_id as string)}`).catch(() => ({ data: { is_paused: false } })),
        axios.post(`${API_URL}/api/narrative/${encodeURIComponent(pool_id as string)}`).catch(() => null),
      ]);

      if (riskRes) setRiskData(riskRes.data);
      setHistory(historyRes?.data?.records || []);
      setAlerts(alertsRes?.data?.alerts || []);
      if (pauseRes?.data?.is_paused !== undefined) setPoolPaused(pauseRes.data.is_paused);
      if (narrativeRes?.data) setNarrativeData(narrativeRes.data);

      const proto = protocolsRes?.data?.find((p: any) => p.pool_id === pool_id);
      setProtocol(proto);

      setLoading(false);
    } catch (err: any) {
      setError(err.message || 'Failed to load protocol data');
      setLoading(false);
    }
  };

  const handlePredict = async () => {
    if (!pool_id) return;
    setIsPredicting(true);
    try {
      await axios.post(`${API_URL}/api/risk/predict/${encodeURIComponent(pool_id as string)}`);
      await fetchData();
    } catch (err: any) {
      console.error('Prediction error:', err);
    } finally {
      setIsPredicting(false);
    }
  };

  const handleEmergencyPause = async () => {
    if (!pool_id) return;
    setShowPauseModal(false);
    setPauseError(null);
    setIsPausing(true);

    try {
      const response = await axios.post(`${API_URL}/api/emergency-pause`, {
        pool_id: pool_id
      });

      // Display the response with correct tx_hash and explorer_url from backend
      setPauseResult(response.data);
      // Refresh data after 2 seconds to update pause status
      setTimeout(async () => {
        await fetchData();
        // Auto-clear success banner after 8 seconds
        setTimeout(() => setPauseResult(null), 8000);
      }, 2000);
    } catch (err: any) {
      setPauseResult({
        success: false,
        error: err.response?.data?.detail || err.message || 'Failed to pause pool',
        pool_id: pool_id
      });
      // Auto-clear error banner after 8 seconds
      setTimeout(() => setPauseResult(null), 8000);
    } finally {
      setIsPausing(false);
    }
  };

  const handleEmergencyUnpause = async () => {
    if (!pool_id) return;
    setShowUnpauseModal(false);
    setIsUnpausing(true);

    try {
      const response = await axios.post(`${API_URL}/api/emergency-unpause`, {
        pool_id: pool_id
      });

      // Display the response with correct tx_hash and explorer_url from backend
      setPauseResult(response.data);
      // Refresh data after 2 seconds to update pause status
      setTimeout(async () => {
        await fetchData();
        // Auto-clear success banner after 8 seconds
        setTimeout(() => setPauseResult(null), 8000);
      }, 2000);
    } catch (err: any) {
      setPauseResult({
        success: false,
        error: err.response?.data?.detail || err.message || 'Failed to unpause pool',
        pool_id: pool_id
      });
      // Auto-clear error banner after 8 seconds
      setTimeout(() => setPauseResult(null), 8000);
    } finally {
      setIsUnpausing(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [pool_id]);

  if (!pool_id) return null;

  if (error && !riskData) {
    return (
      <div className="container mx-auto px-4 py-12">
        <Link href="/protocols" className="text-defi-primary hover:underline flex items-center gap-2 mb-6">
          <ArrowLeft className="w-4 h-4" />
          Back to Protocols
        </Link>
        <ErrorFallback error={error} onRetry={fetchData} />
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Back link */}
      <Link href="/protocols" className="text-defi-primary hover:underline flex items-center gap-2 mb-6">
        <ArrowLeft className="w-4 h-4" />
        Back to Protocols
      </Link>

      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-white mb-2" data-testid="pool-title">
            {pool_id}
          </h1>
          {protocol && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <span className="text-gray-400">{protocol.protocol}</span>
                <span className="px-2 py-0.5 text-xs rounded bg-dark-600 text-gray-400">
                  {protocol.category}
                </span>
                {protocol.data_source === 'live' && (
                  <span className="flex items-center gap-1 text-xs text-risk-low">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-risk-low opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-risk-low" />
                    </span>
                    Live Data
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <span>
                  Data source: {protocol.data_source === 'live' ? 'DeFiLlama' : 'Cached'}
                </span>
                <span>•</span>
                <span>
                  Updated {formatDistanceToNow(new Date(protocol.last_update || protocol.last_update), { addSuffix: true })}
                </span>
              </div>
            </div>
          )}
        </div>
        <div className="flex gap-3">
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={handlePredict}
            disabled={isPredicting}
            className="px-4 py-2 bg-defi-primary text-white rounded-lg flex items-center gap-2 disabled:opacity-50"
            data-testid="predict-button"
          >
            <RefreshCw className={`w-4 h-4 ${isPredicting ? 'animate-spin' : ''}`} />
            {isPredicting ? 'Predicting...' : 'Run Prediction'}
          </motion.button>
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => setShowSHAPModal(true)}
            className="px-4 py-2 bg-purple-600 text-white rounded-lg flex items-center gap-2 hover:bg-purple-700 transition-colors"
          >
            <Brain className="w-4 h-4" />
            🔍 Explain Risk
          </motion.button>
          {/* Emergency Pause Button - Only show for HIGH risk and not paused */}
          {riskData && riskData.risk_score >= 75 && !poolPaused && (
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => setShowPauseModal(true)}
              disabled={isPausing}
              className="px-4 py-2 bg-red-600 text-white rounded-lg flex items-center gap-2 disabled:opacity-50 hover:bg-red-700 transition-colors"
            >
              <Pause className="w-4 h-4" />
              {isPausing ? 'Pausing...' : '🚨 Emergency Pause'}
            </motion.button>
          )}
          {/* Pool Paused Indicator with Unpause Button */}
          {poolPaused && (
            <div className="flex gap-2">
              <div className="px-4 py-2 bg-red-600/20 border-2 border-red-600/50 text-red-400 rounded-lg flex items-center gap-2 animate-pulse">
                <AlertTriangle className="w-5 h-5" />
                <span className="font-semibold">🛑 POOL BLOCKED</span>
              </div>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setShowUnpauseModal(true)}
                disabled={isUnpausing}
                className="px-4 py-2 bg-emerald-600 text-white rounded-lg flex items-center gap-2 disabled:opacity-50 hover:bg-emerald-700 transition-colors"
              >
                <Pause className="w-4 h-4" />
                {isUnpausing ? 'Unpausing...' : '✅ Unpause Pool'}
              </motion.button>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 space-y-6">
            <LoadingSkeleton type="gauge" />
            <LoadingSkeleton type="chart" />
          </div>
          <div className="space-y-6">
            <LoadingSkeleton type="card" />
            <LoadingSkeleton type="card" />
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Row 1: Risk Score + Explainability */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Risk Score Card */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="md:col-span-2 glass-card p-6"
            >
              <h2 className="text-xl font-semibold text-white mb-6">Current Risk Assessment</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                {/* Gauge */}
                <div className="flex justify-center">
                  {riskData ? (
                    <RiskGaugeAnimated score={riskData.risk_score} size={280} />
                  ) : (
                    <div className="text-center py-12">
                      <p className="text-gray-400">No risk data available</p>
                      <button
                        onClick={handlePredict}
                        className="mt-4 px-4 py-2 bg-defi-primary text-white rounded-lg text-sm"
                      >
                        Generate Prediction
                      </button>
                    </div>
                  )}
                </div>

                {/* Info */}
                {riskData && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-sm text-gray-500 mb-1">Risk Score</div>
                      <div className="text-5xl font-bold text-white" data-testid="risk-score">
                        {riskData.risk_score.toFixed(1)}
                        <span className="text-xl text-gray-500 font-normal">/100</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="p-3 bg-dark-800/50 rounded-lg">
                        <div className="text-xs text-gray-500 mb-1">Risk Level</div>
                        <div
                          className={`text-lg font-bold ${
                            riskData.risk_level === 'HIGH'
                              ? 'text-risk-high'
                              : riskData.risk_level === 'MEDIUM'
                              ? 'text-risk-medium'
                              : 'text-risk-low'
                          }`}
                        >
                          {riskData.risk_level}
                        </div>
                      </div>
                      <div className="p-3 bg-dark-800/50 rounded-lg">
                        <div className="text-xs text-gray-500 mb-1">Early Warning</div>
                        <div className="text-lg font-bold text-defi-secondary">
                          {riskData.early_warning_score?.toFixed(1) || 'N/A'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-sm text-gray-400">
                      <Clock className="w-4 h-4" />
                      Updated {formatDistanceToNow(new Date(riskData.timestamp), { addSuffix: true })}
                    </div>

                    {riskData.model_version && (
                      <div className="text-xs text-gray-500">
                        Model: {riskData.model_version} • Horizon: {riskData.prediction_horizon || '1h'}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </motion.div>

            {/* Explainability Card */}
            {riskData && (
              <ExplainabilityCard
                reasons={riskData.enhanced_top_reasons || riskData.top_reasons || []}
                explainability={riskData.explainability}
                confidence={riskData.confidence}
                confidenceReason={riskData.confidence_reason}
              />
            )}
          </div>

          {/* Time to Critical Risk */}
          {pool_id && (
            <div className="space-y-3">
              <h2 className="text-xl font-semibold text-white">Time to Critical Risk</h2>
              <TimeToFailure poolId={pool_id as string} />
            </div>
          )}

          {/* Row 2: Timeline + Feature Info */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Timeline Chart */}
            <div className="md:col-span-2">
              <RiskTimelineChart
                data={history.map((h) => ({
                  timestamp: h.timestamp,
                  risk_score: h.risk_score,
                  risk_level: h.risk_level,
                  has_alert: false,
                }))}
                loading={false}
              />
            </div>

            {/* Right Column: Feature Snapshot + Model Transparency */}
            <div className="space-y-6">
              {protocol && (
                <FeatureSnapshotPanel
                  features={{
                    tvl: protocol.tvl,
                    volume_24h: protocol.volume_24h,
                  }}
                />
              )}
              <ModelTransparencyPanel compact />
            </div>
          </div>

          {/* Row 3: Risk Analysis + Health Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Risk Analysis */}
            {riskData && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="md:col-span-2 glass-card p-6"
              >
                <RiskAnalysisCard
                  narrative={
                    narrativeData?.narrative ||
                    `Risk score for ${pool_id} is currently ${riskData.risk_score?.toFixed(1) || 'N/A'}. Review liquidity and reserve metrics, and continue monitoring for abrupt changes in volatility.`
                  }
                  generatedAt={narrativeData?.generated_at || riskData.timestamp}
                  method={narrativeData?.method || 'template'}
                  onRefresh={() => {
                    fetchData();
                  }}
                />
              </motion.div>
            )}

            {/* Risk Component Breakdown */}
            {riskData && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 }}
                className="glass-card p-6"
              >
                <HealthBreakdown shapValues={riskData.shap_values || []} compact />
              </motion.div>
            )}
          </div>

          {/* Row 4: Alerts (Full Width) */}
          {alerts.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="glass-card p-6"
            >
              <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-risk-high" />
                Pool Alerts ({alerts.length})
              </h3>
              <AlertFeed alerts={alerts.slice(0, 3)} compact />
            </motion.div>
          )}

          <section>
            <h2 className="text-lg font-semibold mb-3 text-white">Autonomous Protection</h2>
            <AutoDefensePanel poolId={pool_id as string} />
          </section>
        </div>
      )}

      {/* Emergency Pause Confirmation Modal */}
      {showPauseModal && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowPauseModal(false)}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            className="glass-card p-6 max-w-md w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-white mb-4">⚠️ Emergency Pause Confirmation</h3>
            <p className="text-gray-300 mb-6">
              This will execute a real transaction on Stellar Testnet to pause the pool.
              This action should only be taken in emergency situations.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowPauseModal(false)}
                className="px-4 py-2 bg-dark-700 text-gray-300 rounded-lg hover:bg-dark-600 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleEmergencyPause}
                disabled={isPausing}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors flex items-center gap-2"
              >
                {isPausing && (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-transparent animate-spin" />
                    Executing...
                  </>
                )}
                {!isPausing && 'Confirm Emergency Pause'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* Emergency Unpause Confirmation Modal */}
      {showUnpauseModal && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowUnpauseModal(false)}
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            className="glass-card p-6 max-w-md w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-white mb-4">✅ Unpause Pool Confirmation</h3>
            <p className="text-gray-300 mb-6">
              This will execute a transaction on Stellar Testnet to unpause the pool and restore normal operations.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowUnpauseModal(false)}
                className="px-4 py-2 bg-dark-700 text-gray-300 rounded-lg hover:bg-dark-600 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleEmergencyUnpause}
                disabled={isUnpausing}
                className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors flex items-center gap-2"
              >
                {isUnpausing && (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-transparent animate-spin" />
                    Executing...
                  </>
                )}
                {!isUnpausing && 'Confirm Unpause'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* Success/Error Banners */}
      {pauseResult && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="fixed top-4 right-4 z-40 max-w-md"
        >
          {pauseResult.success ? (
            <div className="glass-card p-4 border-l-4 border-green-500 bg-green-500/10">
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-green-500 flex items-center justify-center flex-shrink-0">
                  <span className="text-white text-sm">✓</span>
                </div>
                <div className="flex-1">
                  <h4 className="text-green-400 font-semibold mb-1">Pool Successfully Paused</h4>
                  <p className="text-gray-300 text-sm mb-2">
                    Pool has been paused on Stellar Testnet
                  </p>
                  {pauseResult.tx_hash && (
                    <div className="flex items-center gap-2">
                      <span className="text-gray-400 text-sm">Transaction:</span>
                      <code className="bg-dark-800 px-2 py-1 rounded text-xs text-gray-300 font-mono">
                        {pauseResult.tx_hash}
                      </code>
                      {pauseResult.explorer_url && (
                        <a
                          href={pauseResult.explorer_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-defi-primary hover:text-defi-secondary text-sm underline flex items-center gap-1"
                        >
                          View on Stellar Explorer →
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="glass-card p-4 border-l-4 border-red-500 bg-red-500/10">
              <div className="flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-red-500 flex items-center justify-center flex-shrink-0">
                  <span className="text-white text-sm">✗</span>
                </div>
                <div className="flex-1">
                  <h4 className="text-red-400 font-semibold mb-1">Emergency Pause Failed</h4>
                  <p className="text-gray-300 text-sm mb-3">
                    {pauseResult.error || 'Unknown error occurred'}
                  </p>
                  {pauseResult.error && (
                    <>
                      {pauseResult.error.includes('pending') && (
                        <p className="text-gray-400 text-xs mb-2">
                          💡 Risk data is being submitted to the blockchain. Please wait a moment and try again.
                        </p>
                      )}
                      {pauseResult.error.includes('oracle contract') && (
                        <p className="text-gray-400 text-xs mb-2">
                          💡 The oracle contract configuration needs to be verified. Contact the administrator to check contract addresses.
                        </p>
                      )}
                      {pauseResult.submitted && (
                        <p className="text-gray-400 text-xs mb-2">
                          💡 Risk data was submitted successfully. Please try pausing again in a few moments.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* Loading Overlay */}
      {isPausing && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
        >
          <div className="glass-card p-6 text-center">
            <div className="w-8 h-8 border-2 border-white/30 border-t-transparent animate-spin mx-auto mb-4" />
            <p className="text-white font-medium">Executing on-chain transaction...</p>
            <p className="text-gray-400 text-sm mt-2">Please wait while we pause the pool</p>
          </div>
        </motion.div>
      )}

      {/* Unpause Loading Overlay */}
      {isUnpausing && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
        >
          <div className="glass-card p-6 text-center">
            <div className="w-8 h-8 border-2 border-white/30 border-t-transparent animate-spin mx-auto mb-4" />
            <p className="text-white font-medium">Executing on-chain transaction...</p>
            <p className="text-gray-400 text-sm mt-2">Please wait while we unpause the pool</p>
          </div>
        </motion.div>
      )}
    </div>
  );
}