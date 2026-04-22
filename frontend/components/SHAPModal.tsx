import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import axios from 'axios';

interface SHAPValue {
  feature: string;
  impact: number;
  direction: string;
  plain_english: string;
}

interface SHAPResponse {
  pool_id: string;
  risk_score: number;
  risk_level: string;
  shap_values?: SHAPValue[]; // ✅ made optional
  summary_sentence: string;
  model_version: string;
  timestamp: string;
}

interface SHAPModalProps {
  isOpen: boolean;
  onClose: () => void;
  poolId: string;
  poolName?: string;
}

export default function SHAPModal({ isOpen, onClose, poolId, poolName }: SHAPModalProps) {
  const [shapData, setShapData] = useState<SHAPResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || 'http://localhost:8001';

  useEffect(() => {
    if (isOpen && poolId) {
      fetchSHAPData();
    }
  }, [isOpen, poolId]);

  const fetchSHAPData = async () => {
    setLoading(true);
    setError(null);
    
    try {
      const response = await axios.post(`${API_URL}/infer`, {
        pool_id: poolId
      });
      
      setShapData(response.data);
    } catch (err: any) {
      setError(err.response?.data?.detail || err.message || 'Failed to fetch SHAP explanations');
    } finally {
      setLoading(false);
    }
  };

  const getRiskColor = (score: number) => {
    if (score >= 65) return 'text-risk-high';
    if (score >= 30) return 'text-risk-medium';
    return 'text-risk-low';
  };

  const getBarColor = (direction: string) => {
    return direction === 'increases_risk' ? '#ef4444' : '#10b981';
  };

  const getRiskLevelColor = (level: string) => {
    switch (level) {
      case 'HIGH': return 'bg-risk-high';
      case 'MEDIUM': return 'bg-risk-medium';
      case 'LOW': return 'bg-risk-low';
      default: return 'bg-gray-500';
    }
  };

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length > 0) {
      const data = payload[0].payload;
      return (
        <div className="bg-dark-800 border border-white/20 rounded-lg p-3 shadow-lg">
          <p className="text-white font-medium">{data.feature}</p>
          <p className="text-gray-300 text-sm">{data.plain_english}</p>
          <p className="text-gray-400 text-xs">
            Impact: {(data.impact ?? 0).toFixed(2)} points
          </p>
        </div>
      );
    }
    return null;
  };

  if (!isOpen) return null;

  // ✅ SAFE fallback (MAIN FIX)
  const factors = shapData?.shap_values ?? [];

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          className="glass-card rounded-xl max-w-4xl w-full max-h-[90vh] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-white/10">
            <div>
              <h2 className="text-xl font-bold text-white mb-1">
                🔍 Why is this pool risky?
              </h2>
              {poolName && (
                <p className="text-gray-400 text-sm">{poolName}</p>
              )}
            </div>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-white transition-colors p-2 hover:bg-white/10 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Content */}
          <div className="p-6 overflow-y-auto max-h-[60vh]">
            {loading ? (
              <div className="text-center py-8 text-gray-400">
                Loading SHAP analysis...
              </div>
            ) : error ? (
              <div className="text-center text-red-400">{error}</div>
            ) : shapData ? (
              <div className="space-y-6">

                {/* Risk Score */}
                <div className="text-center">
                  <div className={`inline-flex items-center gap-4 px-6 py-3 rounded-xl ${getRiskLevelColor(shapData.risk_level)}`}>
                    <span className="text-4xl font-bold text-white">
                      {(shapData.risk_score ?? 0).toFixed(0)}
                    </span>
                    <span className="text-white font-medium">
                      {shapData.risk_level}
                    </span>
                  </div>
                  <p className="text-gray-400 italic text-sm mt-2">
                    {shapData.summary_sentence}
                  </p>
                </div>

                {/* Chart */}
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={factors}>
                    <XAxis type="number" />
                    <YAxis dataKey="feature" type="category" />
                    <Bar dataKey="impact">
                      {factors.map((entry, index) => (
                        <Cell key={index} fill={getBarColor(entry.direction)} />
                      ))}
                    </Bar>
                    <Tooltip content={<CustomTooltip />} />
                  </BarChart>
                </ResponsiveContainer>

                {/* Top 3 */}
                <div>
                  <h3 className="text-white mb-3">Top Factors</h3>
                  {factors.length > 0 ? (
                    factors.slice(0, 3).map((factor, index) => (
                      <div key={index} className="mb-2 text-sm">
                        {index + 1}. {factor.plain_english}
                      </div>
                    ))
                  ) : (
                    <p className="text-gray-500">No explanation data available</p>
                  )}
                </div>

              </div>
            ) : null}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}