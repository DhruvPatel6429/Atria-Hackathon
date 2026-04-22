import { useState, useEffect, useMemo } from "react";
import axios from "axios";
import { motion } from "framer-motion";
import { Eye, AlertTriangle, RefreshCw, TrendingDown, Shield } from "lucide-react";
import { useBackendFetchSync } from "../hooks/useBackendFetchSync";

const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || "http://localhost:8001";

interface Threat {
  id?:                   string;
  threat_id?:            string;
  protocol?:             string;
  protocol_name?:        string;
  pool_id?:              string;
  chain?:                string;
  date?:                 string;
  detected_at?:          string;
  type?:                 string;
  threat_type?:          string;
  severity:              "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  amount_usd?:           number;
  amount_formatted?:     string;
  recovered_formatted?:  string;
  loss_pct?:             number;
  description:           string;
  attacker?:             string;
  veririsk_would_detect?: boolean;
  detection_method?:     string;
  early_warning_hours?:   number;
  confidence_score?:     number;
  historical_match?:     string;
  recommended_action?:   string;
  tags?:                 string[];
}

interface ThreatResponse {
  threats: Threat[];
  total?:   number;
  source?:  string;
  stats?: {
    active_threats?:        number;
    protocols_monitored?:   number;
    threats_blocked_today?:  number;
    severity_breakdown?:    Record<string, number>;
    last_scan?:             string;
  };
  statistics?: {
    active_threats?:        number;
    protocols_monitored?:   number;
    threats_blocked_today?:  number;
    severity_breakdown?:    Record<string, number>;
    last_scan?:             string;
  };
}

const SEVERITY_STYLES = {
  CRITICAL: "bg-red-500/20 text-red-300 border border-red-500/30",
  HIGH:     "bg-orange-500/20 text-orange-300 border border-orange-500/30",
  MEDIUM:   "bg-yellow-500/20 text-yellow-300 border border-yellow-500/30",
  LOW:      "bg-green-500/20 text-green-300 border border-green-500/30",
};

export default function ThreatIntel() {
  const [data,    setData]    = useState<ThreatResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [filter,  setFilter]  = useState<"ALL" | "CRITICAL" | "HIGH" | "ACTIONABLE">("ALL");

  const fetchData = async (showLoader = false) => {
    if (showLoader) {
      setLoading(true);
    }
    setError(null);
    let retries = 2;
    
    while (retries >= 0) {
      try {
        // Fetch real predictions from protocols for threat intel
        const res = await axios.get(`${API_URL}/api/predictions-for-submission`, { timeout: 15000 });
        
        // Convert predictions to threat format
        const allPredictions = [...(res.data.unsubmitted || []), ...(res.data.submitted || [])];

        // Build rising/danger classification from score progression per pool.
        const previousScoreByPool = new Map<string, number>();
        const classifiedPredictions = [...allPredictions]
          .sort((a: any, b: any) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
          .map((pred: any) => {
            const previousScore = previousScoreByPool.get(pred.pool_id);
            const delta = previousScore == null ? 0 : pred.risk_score - previousScore;
            previousScoreByPool.set(pred.pool_id, pred.risk_score);

            let threatClass = "WATCH";
            if (pred.risk_score >= 80) {
              threatClass = "CRITICAL";
            } else if (delta >= 8) {
              threatClass = "RISING";
            } else if (pred.risk_level === "HIGH") {
              threatClass = "DANGEROUS";
            } else if (pred.risk_score >= 50) {
              threatClass = "ALERT";
            }

            return { ...pred, delta, threatClass };
          })
          .reverse();

        const threats = classifiedPredictions.map((pred: any, i: number) => ({
          id: pred.id || `pred-${i}`,
          threat_id: `pred-${pred.id}`,
          protocol: pred.pool_id,
          protocol_name: pred.pool_id.replace(/_/g, ' ').toUpperCase(),
          pool_id: pred.pool_id,
          chain: "Stellar",
          date: new Date(pred.timestamp).toLocaleDateString(),
          detected_at: pred.timestamp,
          type: "RISK_PREDICTION",
          threat_type: "RISK_PREDICTION",
          severity: pred.risk_level === "HIGH" ? "CRITICAL" : pred.risk_level === "MEDIUM" ? "HIGH" : "MEDIUM",
          description: `[${pred.threatClass}] Risk score: ${pred.risk_score.toFixed(1)} (${pred.delta >= 0 ? "+" : ""}${pred.delta.toFixed(1)} delta) — ${pred.risk_level} risk detected on protocol`,
          veririsk_would_detect: true,
          tags: [pred.risk_level, pred.threatClass],
          confidence_score: Math.min(pred.risk_score / 100, 0.99),
          recommended_action: `Review ${pred.pool_id} on Protocols page`
        }));
        
        const statistics = {
          active_threats: allPredictions.length,
          protocols_monitored: new Set(allPredictions.map((p: any) => p.pool_id)).size,
          threats_blocked_today: classifiedPredictions.filter((p: any) => ["CRITICAL", "DANGEROUS", "ALERT", "RISING"].includes(p.threatClass)).length,
          severity_breakdown: {
            CRITICAL: allPredictions.filter((p: any) => p.risk_level === "HIGH").length,
            HIGH: allPredictions.filter((p: any) => p.risk_level === "MEDIUM").length,
            MEDIUM: allPredictions.filter((p: any) => p.risk_level === "LOW").length,
          },
          last_scan: new Date().toISOString()
        };
        
        setData({
          threats,
          statistics,
          stats: statistics,
          total: threats.length,
          source: res.data.source === "empty" ? "empty" : "real"
        });
        break;
      } catch (err: any) {
        retries--;
        if (retries < 0) {
          setError(
            err.response?.data?.detail || 
            err.message || 
            "Failed to load threat intelligence. Please click the retry button."
          );
        } else {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }
    }
    if (showLoader) {
      setLoading(false);
    }
  };

  useBackendFetchSync(() => fetchData(false));

  useEffect(() => {
    // Initial load with spinner
    fetchData(true);
  }, []);

  const stats = data?.stats || data?.statistics;
  const threats = data?.threats || [];
  const source = data?.source || "anomaly";

  const filtered = useMemo(() => threats.filter(t => {
    if (filter === "CRITICAL")   return t.severity === "CRITICAL";
    if (filter === "HIGH")       return t.severity === "HIGH" || t.severity === "CRITICAL";
    if (filter === "ACTIONABLE") return Boolean(t.recommended_action) || t.severity === "HIGH" || t.severity === "CRITICAL";
    return true;
  }), [threats, filter]);

  const severityBreakdown = stats?.severity_breakdown || {};
  const criticalCount = severityBreakdown.CRITICAL || 0;
  const highCount = severityBreakdown.HIGH || 0;

  if (loading) return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-defi-primary/30 border-t-defi-primary animate-spin rounded-full mx-auto mb-4" />
        <p className="text-gray-400 text-sm">Loading threat intelligence...</p>
      </div>
    </div>
  );

  if (error) return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
      <AlertTriangle className="w-12 h-12 text-red-400" />
      <h2 className="text-xl font-bold text-white">Threat Intelligence Error</h2>
      <p className="text-gray-400 text-sm">{error}</p>
      <button
        onClick={fetchData}
        className="px-4 py-2 bg-defi-primary text-white rounded-lg text-sm flex items-center gap-2"
      >
        <RefreshCw className="w-4 h-4" /> Retry
      </button>
    </div>
  );

  return (
    <div className="container mx-auto px-4 py-8 max-w-6xl">

      {/* Header */}
      <div className="flex items-start justify-between mb-8 flex-wrap gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Eye className="w-6 h-6 text-defi-primary" />
            <h1 className="text-2xl font-bold text-white">Threat Intelligence</h1>
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
              {source === "anomaly" ? "Anomaly Feed" : source}
            </span>
            {source === "live" && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-green-500/20 text-green-400 border border-green-500/30">
                Live
              </span>
            )}
            {source === "historical" && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                Historical Archive
              </span>
            )}
          </div>
          <p className="text-gray-400 text-sm">
            Live anomaly feed — showing what VeriRisk detects and which actions it recommends
          </p>
        </div>
        <button
          onClick={fetchData}
          className="flex items-center gap-2 px-3 py-2 rounded-lg border border-white/10 text-gray-400 hover:text-white hover:border-white/20 text-sm transition-colors"
        >
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {/* Stats row */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: "Active Threats",      value: String(stats.active_threats ?? data?.total ?? threats.length), icon: <AlertTriangle className="w-5 h-5 text-red-400" /> },
            { label: "Protocols Monitored", value: String(stats.protocols_monitored ?? 0),                           icon: <TrendingDown  className="w-5 h-5 text-orange-400" /> },
            { label: "Blocked Today",       value: String(stats.threats_blocked_today ?? 0),                         icon: <Shield        className="w-5 h-5 text-green-400" /> },
            { label: "Critical / High",     value: `${criticalCount} / ${highCount}`,                                icon: <Eye           className="w-5 h-5 text-defi-primary" /> },
          ].map(stat => (
            <div key={stat.label} className="glass-card p-4">
              <div className="flex items-center gap-2 mb-1">{stat.icon}</div>
              <div className="text-2xl font-bold text-white">{stat.value}</div>
              <div className="text-xs text-gray-500 mt-0.5">{stat.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex gap-2 mb-6 flex-wrap">
        {(["ALL", "CRITICAL", "HIGH", "ACTIONABLE"] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === f
                ? "bg-defi-primary text-white"
                : "bg-dark-800 text-gray-400 hover:text-white border border-white/10"
            }`}
          >
            {f === "ACTIONABLE" ? "Actionable" : f}
          </button>
        ))}
      </div>

      {/* Threat cards */}
      <div className="space-y-4">
        {filtered.map((threat, i) => (
          <motion.div
            key={threat.id || threat.threat_id || threat.pool_id || `${threat.protocol_name || threat.protocol || "threat"}-${i}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04 }}
            className="glass-card p-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start gap-4">
              {/* Left: main info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  <h3 className="text-white font-semibold">{threat.protocol || threat.protocol_name || threat.pool_id || "Unknown Protocol"}</h3>
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${SEVERITY_STYLES[threat.severity]}`}>
                    {threat.severity}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-dark-700 text-gray-400 border border-white/10">
                    {threat.type || threat.threat_type || "THREAT"}
                  </span>
                  <span className="text-xs text-gray-500">{threat.chain || "On-chain"} · {threat.date || threat.detected_at || "recent"}</span>
                </div>

                <p className="text-gray-300 text-sm leading-relaxed mb-3">{threat.description}</p>

                {/* VeriRisk detection */}
                <div className={`flex items-start gap-2 text-xs rounded-lg px-3 py-2 ${
                  threat.veririsk_would_detect === false
                    ? "bg-gray-800/60 border border-white/10 text-gray-500"
                    : "bg-green-500/10 border border-green-500/20 text-green-300"
                }`}>
                  <Shield className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                  <div>
                    {threat.veririsk_would_detect === false ? (
                      <>
                        <span className="font-semibold text-gray-400">Recommended action: </span>
                        {threat.recommended_action || threat.historical_match || "Monitor closely"}
                      </>
                    ) : (
                      <>
                        <span className="font-semibold text-green-400">Detection signal: </span>
                        {threat.detection_method || threat.recommended_action || threat.historical_match || "Anomaly detection"}
                        {threat.early_warning_hours && threat.early_warning_hours > 0 && (
                          <span className="ml-1 text-green-500">
                            ({threat.early_warning_hours}h early warning)
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {threat.historical_match && (
                  <div className="mt-3 text-xs text-gray-400">
                    Historical match: {threat.historical_match}
                  </div>
                )}

                {/* Tags */}
                {threat.tags?.length > 0 && (
                  <div className="flex gap-1.5 mt-3 flex-wrap">
                    {threat.tags.map(tag => (
                      <span key={tag} className="text-[10px] px-2 py-0.5 rounded bg-dark-700 text-gray-500 border border-white/[0.06]">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Right: amounts */}
              <div className="flex-shrink-0 text-right sm:min-w-[140px]">
                {threat.amount_formatted ? (
                  <>
                    <div className="text-red-400 font-bold text-lg leading-none">
                      {threat.amount_formatted}
                    </div>
                    <div className="text-gray-500 text-xs mt-0.5">drained</div>
                    {threat.loss_pct !== undefined && threat.loss_pct < 100 && (
                      <div className="text-green-400 text-sm font-medium mt-2">
                        {threat.recovered_formatted}
                        <div className="text-gray-600 text-xs font-normal">recovered</div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="glass-card p-3 bg-dark-800/40 border border-white/5 text-left">
                    <div className="text-xs text-gray-500 mb-1">Confidence</div>
                    <div className="text-lg font-bold text-white">
                      {threat.confidence_score !== undefined
                        ? `${(
                            threat.confidence_score <= 1
                              ? threat.confidence_score * 100
                              : threat.confidence_score
                          ).toFixed(1)}%`
                        : "N/A"}
                    </div>
                    <div className="text-xs text-gray-500 mt-1">
                      {threat.recommended_action || "No immediate action"}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        ))}

        {filtered.length === 0 && (
          <div className="text-center py-16 text-gray-500">
            No threats match this filter
          </div>
        )}
      </div>
    </div>
  );
}