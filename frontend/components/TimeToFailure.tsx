import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, ReferenceLine, Tooltip } from 'recharts';
import { AlertCircle, TrendingUp } from 'lucide-react';
import axios from 'axios';

interface TimeToFailureProps {
  poolId: string;
}

interface TimeToFailureData {
  pool_id: string;
  eta_hours: number | null;
  trend: 'RISING' | 'STABLE_OR_FALLING' | 'INSUFFICIENT_DATA';
  current_risk: number | null;
  slope_per_hour: number;
  confidence: number | null;
  data_points: number;
  urgency?: 'CRITICAL' | 'HIGH' | 'MODERATE';
  message?: string;
}

interface RiskHistoryItem {
  risk_score: number;
  timestamp: string;
  risk_level: string;
}

interface RiskHistoryResponse {
  pool_id: string;
  records: RiskHistoryItem[];
  count: number;
}

const CustomTooltip = ({ active, payload }: any) => {
  if (!active || !payload || !payload[0]) return null;
  
  const data = payload[0].payload;
  return (
    <div className="glass-card p-2 border border-white/10">
      <div className="text-xs text-gray-400 mb-1">
        {new Date(data.timestamp).toLocaleString()}
      </div>
      <div className="text-sm font-semibold text-white">
        {data.risk_score.toFixed(1)}
      </div>
    </div>
  );
};

export default function TimeToFailure({ poolId }: TimeToFailureProps) {
  const [data, setData] = useState<TimeToFailureData | null>(null);
  const [historyData, setHistoryData] = useState<RiskHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || 'http://localhost:8001';

  const fetchData = async () => {
    if (!poolId) return;

    try {
      setError(null);
      
      // Fetch time-to-failure prediction
      const ttfRes = await axios.get(
        `${API_URL}/api/risk/time-to-failure/${encodeURIComponent(poolId)}`
      );
      setData(ttfRes.data);

      // Fetch risk history for sparkline
      try {
        const historyRes = await axios.get<RiskHistoryResponse>(
          `${API_URL}/api/risk/history/${encodeURIComponent(poolId)}?hours=48`
        );
        setHistoryData(historyRes.data.records || []);
      } catch (err) {
        console.warn('Failed to fetch history data:', err);
      }

      setLoading(false);
    } catch (err: any) {
      console.error('Error fetching time-to-failure:', err);
      setError(err.message || 'Failed to fetch data');
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 60000); // Refresh every 60 seconds
    return () => clearInterval(interval);
  }, [poolId]);

  if (loading) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-card p-6"
      >
        <div className="h-5 w-48 bg-dark-600 rounded shimmer-loading mb-4" />
        <div className="space-y-4">
          <div className="h-16 w-full bg-dark-600 rounded-lg shimmer-loading" />
          <div className="h-4 w-full bg-dark-600 rounded shimmer-loading" />
          <div className="h-24 w-full bg-dark-600 rounded-lg shimmer-loading" />
        </div>
      </motion.div>
    );
  }

  if (error || !data) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-card p-6 border border-red-500/20 bg-red-500/5"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-1" />
          <div>
            <h3 className="text-sm font-semibold text-red-400 mb-1">
              Unable to compute prediction
            </h3>
            <p className="text-xs text-gray-400">{error || 'No data available'}</p>
          </div>
        </div>
      </motion.div>
    );
  }

  // Stable or insufficient data case
  if (data.eta_hours === null) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-card p-6 border-l-4 border-green-500 bg-green-500/5"
      >
        <div className="flex items-center gap-4">
          <div className="flex-shrink-0">
            <div className="w-12 h-12 rounded-full bg-green-500/20 flex items-center justify-center">
              <TrendingUp className="w-6 h-6 text-green-400" />
            </div>
          </div>
          <div className="flex-1">
            <h3 className="text-lg font-semibold text-white mb-1">
              {data.trend === 'INSUFFICIENT_DATA' ? 'Insufficient Data' : 'Trend Stable'}
            </h3>
            <p className="text-sm text-gray-400 mb-2">
              {data.trend === 'INSUFFICIENT_DATA'
                ? 'Need more historical data to make a prediction'
                : 'No imminent critical failure detected'}
            </p>
            {data.current_risk !== null && data.data_points > 0 && (
              <div className="text-xs text-gray-500">
                Current risk: {data.current_risk} • Data points: {data.data_points}
              </div>
            )}
          </div>
        </div>
      </motion.div>
    );
  }

  // Rising risk case - full card with all sections
  const borderColor =
    data.urgency === 'CRITICAL'
      ? 'border-red-500'
      : data.urgency === 'HIGH'
      ? 'border-amber-500'
      : 'border-yellow-400';

  const bgColor =
    data.urgency === 'CRITICAL'
      ? 'bg-red-50/5'
      : data.urgency === 'HIGH'
      ? 'bg-amber-50/5'
      : 'bg-yellow-50/5';

  const confidenceColor =
    (data.confidence || 0) > 70
      ? 'bg-green-500'
      : (data.confidence || 0) >= 40
      ? 'bg-amber-500'
      : 'bg-red-500';

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className={`glass-card p-6 border-l-4 ${borderColor} ${bgColor}`}
    >
      {/* SECTION 1: Countdown Display */}
      <div className="text-center mb-8 pb-6 border-b border-white/10">
        <div className="text-6xl font-bold text-white mb-2">
          {data.eta_hours}
        </div>
        <div className="text-sm text-gray-400 mb-3">
          hours until critical risk threshold
        </div>
        <div className="inline-block px-3 py-1 rounded-full text-xs font-semibold">
          {data.urgency === 'CRITICAL' && (
            <span className="bg-red-500/30 text-red-300">🔴 CRITICAL</span>
          )}
          {data.urgency === 'HIGH' && (
            <span className="bg-amber-500/30 text-amber-300">🟠 HIGH URGENCY</span>
          )}
          {data.urgency === 'MODERATE' && (
            <span className="bg-yellow-500/30 text-yellow-300">🟡 MODERATE</span>
          )}
        </div>
      </div>

      {/* SECTION 2: Confidence Bar */}
      <div className="mb-8 pb-6 border-b border-white/10">
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-semibold text-gray-300">
            Prediction confidence
          </label>
          <span className="text-sm font-semibold text-white">
            {data.confidence}%
          </span>
        </div>
        <div className="w-full h-2 bg-dark-700 rounded-full overflow-hidden">
          <div
            className={`h-full ${confidenceColor} transition-all duration-500`}
            style={{ width: `${data.confidence}%` }}
          />
        </div>
      </div>

      {/* SECTION 3: Sparkline Chart */}
      {historyData.length > 0 && (
        <div className="mb-8 pb-6 border-b border-white/10">
          <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent mb-4" />
          <ResponsiveContainer width="100%" height={120}>
            <LineChart data={historyData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
              <XAxis dataKey="timestamp" hide />
              <YAxis domain={[0, 100]} hide />
              <Tooltip content={<CustomTooltip />} />
              <ReferenceLine
                y={90}
                stroke="#ef4444"
                strokeDasharray="4"
                label={{ value: 'Critical (90)', position: 'right', fill: '#ef4444', fontSize: 11 }}
              />
              <Line
                type="monotone"
                dataKey="risk_score"
                stroke="#3b82f6"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* SECTION 4: Footer Text */}
      <div className="text-xs text-gray-500">
        Based on {data.data_points} data points • Rising at{' '}
        <span className="text-white font-semibold">{data.slope_per_hour}</span> pts/hr • If
        current trend continues
      </div>
    </motion.div>
  );
}