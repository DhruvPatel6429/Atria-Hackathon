/**
 * frontend/pages/proof-of-prediction.tsx  — REPLACE EXISTING FILE
 *
 * Fixes:
 *  1. No longer shows "0 predictions" — uses /api/proof-stats + /api/submissions
 *     which now return demo data when the DB is empty
 *  2. Properly handles both real and demo submissions
 *  3. Demo badge shown when data is synthetic so it's honest
 *  4. Explorer links still work (real hash for real, fake hash for demo)
 */

import { useState, useEffect } from "react";
import axios from "axios";
import { motion } from "framer-motion";
import { BookOpen, ExternalLink, RefreshCw, CheckCircle, Clock, Database } from "lucide-react";
import { useBackendFetchSync } from "../hooks/useBackendFetchSync";

const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || "http://localhost:8001";

interface Submission {
  id:           number;
  pool_id:      string;
  risk_score:   number;
  risk_level:   string;
  tx_hash:      string | null;
  ledger_sequence: number | null;
  timestamp:    string;
  validated:    boolean;
  explorer_url: string | null;
  is_demo:      boolean;
  submitted:    boolean;
  outcome?:     string;
  chain_status?: string;
}

interface Stats {
  committed: number;
  submitted?: number;
  validated: number;
  source:    string;
  note?:     string;
}

const RISK_COLORS: Record<string, string> = {
  HIGH:   "text-risk-high",
  MEDIUM: "text-risk-medium",
  LOW:    "text-risk-low",
};

export default function ProofOfPrediction() {
  const [stats,       setStats]       = useState<Stats | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState<string | null>(null);
  const [submitting,  setSubmitting]  = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [submitResult, setSubmitResult] = useState<any>(null);

  const fetchData = async (showLoader = false) => {
    if (showLoader) {
      setLoading(true);
    }
    setError(null);
    try {
      const [statsRes, predsRes] = await Promise.all([
        axios.get(`${API_URL}/api/proof-stats`).catch(() => ({ data: { committed: 0, submitted: 0, validated: 0, source: "unknown" } })),
        axios.get(`${API_URL}/api/predictions-for-submission`).catch(() => ({ data: { unsubmitted: [], submitted: [], source: "unknown" } })),
      ]);
      setStats(statsRes.data);
      setSubmissions([...(predsRes.data.unsubmitted || []), ...(predsRes.data.submitted || [])]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      if (showLoader) {
        setLoading(false);
      }
    }
  };

  useBackendFetchSync(() => fetchData(false));

  const handleSubmitPredictions = async () => {
    setSubmitting(true);
    setSubmitMessage(null);
    setSubmitResult(null);
    try {
      const res = await axios.post(`${API_URL}/api/submit-predictions`);
      
      if (res.data.submitted_count > 0) {
        setSubmitResult({
          success: true,
          count: res.data.submitted_count,
          submissions: res.data.submissions || []
        });
        setSubmitMessage(`✓ ${res.data.submitted_count} predictions submitted to Stellar`);
        
        // Refresh data after 3 seconds
        setTimeout(() => {
          fetchData(false);
          setSubmitResult(null);
          setSubmitMessage(null);
        }, 3000);
      } else {
        setSubmitMessage(`ℹ No unsubmitted predictions found`);
      }
    } catch (err: any) {
      setSubmitMessage(`✗ Failed: ${err.response?.data?.message || err.message}`);
      setSubmitResult({
        success: false,
        error: err.response?.data?.message || err.message
      });
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    fetchData(true);
  }, []);

  const isDemo = stats?.source === "demo";
  const isEmpty = stats?.source === "empty";
  const isReal = stats?.source === "real";

  if (loading) return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-defi-primary/30 border-t-defi-primary animate-spin rounded-full mx-auto mb-4" />
        <p className="text-gray-400 text-sm">Loading proof records...</p>
      </div>
    </div>
  );

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">

      {/* Header */}
      <div className="text-center mb-10">
        <div className="flex items-center justify-center gap-2 mb-3">
          <BookOpen className="w-7 h-7 text-defi-primary" />
          <h1 className="text-3xl font-bold text-white">Proof of Prediction</h1>
          {isDemo && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 font-medium">
              Demo Data
            </span>
          )}
          {isReal && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-green-500/20 text-green-400 border border-green-500/30 font-medium">
              Live Data
            </span>
          )}
        </div>
        <p className="text-gray-400 font-medium">Immutable On-Chain Record</p>
        <p className="text-gray-500 text-sm mt-1 max-w-xl mx-auto">
          Every VeriRisk prediction is cryptographically committed to Stellar before outcomes are known
        </p>
        {isEmpty && (
          <p className="text-amber-400 text-sm mt-3 max-w-xl mx-auto">
            💡 Visit protocol pages and check risk scores to generate prediction records. Each risk fetch is automatically recorded.
          </p>
        )}
        
        {/* Submit button */}
        <div className="mt-4 flex flex-col items-center justify-center gap-3">
          <div className="flex items-center justify-center gap-2">
            <button
              onClick={handleSubmitPredictions}
              disabled={submitting || submissions.filter(s => !s.submitted && s.submittable).length === 0}
              className="px-4 py-2 bg-defi-primary hover:bg-defi-primary/90 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {submitting ? (
                <>
                  <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" />
                  Push {submissions.filter(s => !s.submitted && s.submittable).length} to Chain
                </>
              )}
            </button>
            {submitMessage && (
              <span className={`text-sm font-medium ${submitMessage.startsWith('✓') ? 'text-green-400' : submitMessage.startsWith('ℹ') ? 'text-blue-400' : 'text-red-400'}`}>
                {submitMessage}
              </span>
            )}
          </div>
          
          {/* Submission results modal */}
          {submitResult?.success && submitResult.submissions?.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-2xl rounded-lg border border-green-500/50 bg-green-500/10 p-4"
            >
              <h3 className="text-green-400 font-semibold mb-3 flex items-center gap-2">
                <CheckCircle className="w-5 h-5" />
                Predictions Submitted to Stellar
              </h3>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {submitResult.submissions.map((sub: any, i: number) => (
                  <div key={i} className="flex items-center justify-between gap-3 p-2 rounded bg-dark-700/50 border border-green-500/20">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-gray-300">
                        <span className="font-medium text-white">{sub.pool_id}</span>
                        <span className="text-gray-500 ml-2">Risk: {sub.risk_score.toFixed(1)}</span>
                      </div>
                      <div className="text-xs text-gray-400 mt-1 font-mono truncate">
                        {sub.tx_hash}
                      </div>
                    </div>
                    <a
                      href={sub.explorer_url || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-shrink-0 px-3 py-1 rounded bg-defi-primary/20 hover:bg-defi-primary/40 text-defi-primary text-xs font-medium transition-colors flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      View
                    </a>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
          
          {submitResult?.success === false && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-2xl rounded-lg border border-red-500/50 bg-red-500/10 p-4"
            >
              <h3 className="text-red-400 font-semibold mb-2">Submission Failed</h3>
              <p className="text-red-300 text-sm">{submitResult.error}</p>
            </motion.div>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="flex items-center justify-center gap-4 mb-8 flex-wrap">
        <div className="text-center">
          <div className="text-4xl font-bold text-white">{stats?.committed ?? 0}</div>
          <div className="text-gray-500 text-sm">predictions recorded</div>
        </div>
        <div className="w-px h-12 bg-white/10" />
        <div className="text-center">
          <div className="text-4xl font-bold text-blue-400">{stats?.submitted ?? 0}</div>
          <div className="text-gray-500 text-sm">submitted on-chain</div>
        </div>
        <div className="w-px h-12 bg-white/10" />
        <div className="text-center">
          <div className="text-4xl font-bold text-green-400">{stats?.validated ?? 0}</div>
          <div className="text-gray-500 text-sm">validated</div>
        </div>
      </div>
      <p className="text-center text-xs text-gray-500 mb-6 -mt-4">
        Validated means prediction accuracy was confirmed after the outcome window (default 24h), not tx confirmation.
      </p>

      {/* Data source notice */}
      {isDemo && (
        <div className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300 flex items-start gap-2">
          <Database className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>
            {stats?.note ?? "Showing demo data. Visit protocol pages to fetch risk scores and generate real records."}
          </span>
        </div>
      )}
      
      {isEmpty && (
        <div className="mb-6 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-sm text-blue-300 flex items-start gap-2">
          <BookOpen className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>
            {stats?.note ?? "No predictions recorded yet. Visit the Protocols page, fetch risk scores to generate predictions you can submit."}
          </span>
        </div>
      )}

      {isReal && (
        <div className="mb-6 rounded-xl border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-300 flex items-start gap-2">
          <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>
            {stats?.note ?? `Showing real prediction data: ${stats?.committed ?? 0} recorded, ${stats?.validated ?? 0} validated`}
          </span>
        </div>
      )}

      {/* Why this matters */}
      <div className="glass-card p-5 mb-8 border-l-4 border-defi-primary">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-full bg-defi-primary/20 flex items-center justify-center flex-shrink-0">
            <CheckCircle className="w-4 h-4 text-defi-primary" />
          </div>
          <div>
            <h3 className="text-white font-semibold mb-1">Why This Matters</h3>
            <p className="text-gray-400 text-sm leading-relaxed">
              Traditional risk tools can claim predictions retroactively. VeriRisk's blockchain commits
              make predictions tamper-proof — the timestamp proves we flagged risk{" "}
              <strong className="text-white">BEFORE</strong> the event occurred. Each prediction is
              permanently recorded on Stellar with cryptographic proof of when it was made.
            </p>
          </div>
        </div>
      </div>

      {/* Prediction timeline */}
      <div>
        <h2 className="text-lg font-semibold text-white mb-4">
          Predictions & On-Chain History
          {isDemo && <span className="text-xs text-gray-500 font-normal ml-2">(demo)</span>}
        </h2>

        {submissions.length === 0 ? (
          <div className="text-center py-16 text-gray-500">
            <Database className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No Predictions Yet</p>
            <p className="text-sm mt-1">Visit the Protocols page and fetch risk scores to generate predictions</p>
          </div>
        ) : (
          <>
            {/* Unsubmitted predictions (ready to push) */}
            {submissions.filter(s => !s.submitted && s.submittable).length > 0 && (
              <div className="mb-8">
                <h3 className="text-sm font-semibold text-green-400 mb-3 flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                  Ready to Submit - High Confidence ({submissions.filter(s => !s.submitted && s.submittable).length})
                </h3>
                <p className="text-xs text-gray-500 mb-3">Only CRITICAL, RISING, and DANGEROUS predictions are submitted on-chain</p>
                <div className="space-y-3">
                  {submissions.filter(s => !s.submitted && s.submittable).map((sub, i) => {
                    const threatColors: Record<string, string> = {
                      CRITICAL: "text-red-400 bg-red-500/20 border-red-500/40",
                      RISING: "text-orange-400 bg-orange-500/20 border-orange-500/40",
                      DANGEROUS: "text-pink-400 bg-pink-500/20 border-pink-500/40",
                    };
                    return (
                      <motion.div
                        key={sub.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.03 }}
                        className="glass-card p-4 border-l-2 border-green-500/50"
                      >
                        <div className="flex items-start justify-between gap-4 flex-wrap">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="text-white font-medium text-sm truncate">{sub.pool_id}</span>
                              <span className={`text-sm font-bold ${RISK_COLORS[sub.risk_level] ?? "text-gray-400"}`}>
                                {sub.risk_score.toFixed(1)}
                              </span>
                              <span className={`text-xs px-1.5 py-0.5 rounded ${RISK_COLORS[sub.risk_level] ?? ""} bg-opacity-10`}>
                                {sub.risk_level}
                              </span>
                              <span className={`text-xs px-2 py-0.5 rounded border font-medium ${threatColors[sub.threat_class as string] || "text-gray-400"}`}>
                                {sub.threat_class}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-1.5 text-xs text-gray-600">
                              <Clock className="w-3 h-3" />
                              {new Date(sub.timestamp).toLocaleString()}
                            </div>
                          </div>
                          <span className="text-xs px-2.5 py-1 rounded-full bg-green-500/20 text-green-300 border border-green-500/30 font-medium">
                            Ready to Push
                          </span>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Unsubmitted but not submittable predictions */}
            {submissions.filter(s => !s.submitted && !s.submittable).length > 0 && (
              <div className="mb-8 opacity-70">
                <h3 className="text-sm font-semibold text-gray-400 mb-3 flex items-center gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-gray-400" />
                  Monitoring - Not Submitting ({submissions.filter(s => !s.submitted && !s.submittable).length})
                </h3>
                <p className="text-xs text-gray-600 mb-3">ALERT and WATCH predictions are kept local for trending analysis</p>
                <div className="space-y-2">
                  {submissions.filter(s => !s.submitted && !s.submittable).map((sub, i) => {
                    const threatColors: Record<string, string> = {
                      ALERT: "text-yellow-400 bg-yellow-500/20 border-yellow-500/40",
                      WATCH: "text-gray-400 bg-gray-500/20 border-gray-500/40",
                    };
                    return (
                      <motion.div
                        key={sub.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.03 }}
                        className="glass-card p-3 border-l-2 border-gray-500/30 bg-gray-500/5 text-sm"
                      >
                        <div className="flex items-center justify-between gap-3 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-gray-300 font-medium">{sub.pool_id}</span>
                            <span className="text-gray-400">{sub.risk_score.toFixed(1)}</span>
                            <span className={`text-xs px-2 py-0.5 rounded border font-medium ${threatColors[sub.threat_class as string] || "text-gray-400"}`}>
                              {sub.threat_class}
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Submitted predictions (on-chain history) */}
            {submissions.filter(s => s.submitted).length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-green-400 mb-3 flex items-center gap-2">
                  <CheckCircle className="w-4 h-4" />
                  On-Chain History ({submissions.filter(s => s.submitted).length})
                </h3>
                <div className="space-y-3">
                  {submissions.filter(s => s.submitted).map((sub, i) => (
                    <motion.div
                      key={sub.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.03 }}
                      className="glass-card p-4 border-l-2 border-green-500/50 bg-green-500/5"
                    >
                      <div className="flex items-start justify-between gap-4 flex-wrap">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span className="text-white font-medium text-sm truncate">{sub.pool_id}</span>
                            <span className={`text-sm font-bold ${RISK_COLORS[sub.risk_level] ?? "text-gray-400"}`}>
                              {sub.risk_score.toFixed(1)}
                            </span>
                            <span className={`text-xs px-1.5 py-0.5 rounded ${RISK_COLORS[sub.risk_level] ?? ""} bg-opacity-10`}>
                              {sub.risk_level}
                            </span>
                          </div>

                          {/* Transaction details */}
                          <div className="mt-2 p-2 rounded bg-dark-700/50 border border-green-500/20">
                            <div className="text-xs text-gray-400 mb-1">Transaction Hash:</div>
                            <div className="flex items-center gap-2">
                              <code className="text-xs text-gray-300 font-mono truncate">{sub.tx_hash}</code>
                              {sub.explorer_url && (
                                <a
                                  href={sub.explorer_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex-shrink-0 text-defi-primary hover:text-defi-secondary transition-colors flex items-center gap-1 text-xs"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  Stellar Explorer
                                </a>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 mt-2 text-xs text-gray-600">
                            <Clock className="w-3 h-3" />
                            {new Date(sub.timestamp).toLocaleString()}
                            {sub.ledger_sequence && (
                              <span className="ml-1">· ledger #{sub.ledger_sequence.toLocaleString()}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex-shrink-0">
                          {sub.chain_status === "CONFIRMED" ? (
                            <span className="flex items-center gap-1 text-xs text-green-400 bg-green-500/10 border border-green-500/20 px-2.5 py-1 rounded-full">
                              <CheckCircle className="w-3 h-3" /> On-chain Success
                            </span>
                          ) : sub.chain_status === "FAILED" ? (
                            <span className="flex items-center gap-1 text-xs text-red-400 bg-red-500/10 border border-red-500/20 px-2.5 py-1 rounded-full">
                              <Clock className="w-3 h-3" /> On-chain Failed
                            </span>
                          ) : sub.outcome === "VALIDATED" ? (
                            <span className="flex items-center gap-1 text-xs text-green-400 bg-green-500/10 border border-green-500/20 px-2.5 py-1 rounded-full">
                              <CheckCircle className="w-3 h-3" /> Validated
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-xs text-blue-400 bg-blue-500/10 border border-blue-500/20 px-2.5 py-1 rounded-full">
                              <Clock className="w-3 h-3" /> Pending
                            </span>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}