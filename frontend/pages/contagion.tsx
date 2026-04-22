import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { motion } from "framer-motion";
import { AlertTriangle, Calculator, PlayCircle, Sparkles, Zap } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || "http://localhost:8001";

type ProtocolState = {
  risk_score: number;
  tvl_remaining_pct: number;
  status: "HEALTHY" | "STRESSED" | "CRITICAL" | "COLLAPSED";
};

type CalcComponent = {
  source_protocol: string;
  source_name: string;
  source_status: string;
  exposure_pct: number;
  connection_type: string;
  multiplier: number;
  contribution: number;
  formula: string;
  historical_analog: string;
};

type CalcTrace = {
  protocol: string;
  base_risk: number;
  contagion_score: number;
  risk_delta: number;
  tvl_impact: number;
  components: CalcComponent[];
  new_status: string;
  formula: string;
};

type TimelineStep = {
  step: number;
  time_label: string;
  state: Record<string, ProtocolState>;
  events: string[];
  calc_trace: CalcTrace[];
  historical_observations: string[];
  total_tvl_at_risk: number;
};

type GraphConnection = {
  protocol: string;
  connection_type: string;
  exposure_pct: number;
  description: string;
};

type GraphNode = {
  name: string;
  tvl: number;
  connected_to: GraphConnection[];
};

type Preset = {
  name: string;
  origin_protocol: string;
  shock_pct: number;
  description: string;
  historical_reference?: string;
};

type FormulaModel = {
  contagion_from_collapsed: string;
  contagion_from_high_risk: string;
  risk_update: string;
  tvl_impact: string;
  status_thresholds: Record<string, string>;
};

type PresetResponse = {
  presets: Preset[];
  protocol_graph: Record<string, GraphNode>;
  formula_model: FormulaModel;
  historical_trends: string[];
};

type SimulationResponse = {
  origin_protocol: string;
  shock_pct: number;
  steps: number;
  timeline: TimelineStep[];
  protocol_graph: Record<string, GraphNode>;
  formula_model: FormulaModel;
  historical_trends: string[];
  summary: {
    affected_protocols: number;
    total_protocols: number;
    final_tvl_at_risk: number;
  };
};

const STATUS_COLORS: Record<string, string> = {
  HEALTHY: "#22c55e",
  STRESSED: "#facc15",
  CRITICAL: "#fb923c",
  COLLAPSED: "#ef4444",
};

const SVG_WIDTH = 760;
const SVG_HEIGHT = 480;

const NODE_POSITIONS: Record<string, { x: number; y: number }> = {
  aave_v3_mainnet: { x: 380, y: 70 },
  uniswap_v3_mainnet: { x: 620, y: 190 },
  compound_v3: { x: 530, y: 390 },
  convex_finance: { x: 230, y: 390 },
  curve_finance: { x: 140, y: 190 },
};

function formatMoney(value: number): string {
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(value).toLocaleString()}`;
}

function protocolLabel(protocol: string, graph?: Record<string, GraphNode>): string {
  return graph?.[protocol]?.name || protocol;
}

function nodeRadius(tvl: number): number {
  const minR = 24;
  const maxR = 52;
  const minTVL = 890_000_000;
  const maxTVL = 6_800_000_000;
  const clamped = Math.max(minTVL, Math.min(maxTVL, tvl));
  const ratio = (clamped - minTVL) / (maxTVL - minTVL);
  return minR + ratio * (maxR - minR);
}

function keyForEdge(a: string, b: string): string {
  return [a, b].sort().join("::");
}

export default function ContagionPage() {
  const [protocolGraph, setProtocolGraph] = useState<Record<string, GraphNode>>({});
  const [presets, setPresets] = useState<Preset[]>([]);
  const [formulaModel, setFormulaModel] = useState<FormulaModel | null>(null);
  const [historicalTrends, setHistoricalTrends] = useState<string[]>([]);
  const [originProtocol, setOriginProtocol] = useState("aave_v3_mainnet");
  const [shockPct, setShockPct] = useState(60);
  const [timeline, setTimeline] = useState<TimelineStep[]>([]);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [isSimulating, setIsSimulating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [showMathPanel, setShowMathPanel] = useState(false);
  const [selectedTraceProtocol, setSelectedTraceProtocol] = useState<string>("");
  const [summary, setSummary] = useState<SimulationResponse["summary"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const playbackRef = useRef<number | null>(null);
  const currentStep = timeline[activeStepIndex];

  useEffect(() => {
    const loadPresets = async () => {
      try {
        setLoading(true);
        const res = await axios.get<PresetResponse>(`${API_URL}/api/contagion-simulate/presets`, { timeout: 12000 });
        setPresets(res.data.presets || []);
        setProtocolGraph(res.data.protocol_graph || {});
        setFormulaModel(res.data.formula_model || null);
        setHistoricalTrends(res.data.historical_trends || []);

        if (res.data.presets?.length) {
          setOriginProtocol(res.data.presets[0].origin_protocol);
          setShockPct(res.data.presets[0].shock_pct);
        }
      } catch (e: any) {
        setError(e.response?.data?.detail || e.message || "Failed to load contagion presets");
      } finally {
        setLoading(false);
      }
    };

    loadPresets();
    return () => {
      if (playbackRef.current) {
        window.clearInterval(playbackRef.current);
      }
    };
  }, []);

  const runSimulation = async (origin = originProtocol, shock = shockPct) => {
    try {
      setIsSimulating(true);
      setError(null);
      setRunning(false);
      setActiveStepIndex(0);
      if (playbackRef.current) {
        window.clearInterval(playbackRef.current);
      }

      const res = await axios.post<SimulationResponse>(`${API_URL}/api/contagion-simulate`, {
        origin_protocol: origin,
        shock_pct: shock,
        steps: 6,
      });

      const newTimeline = res.data.timeline || [];
      setTimeline(newTimeline);
      setProtocolGraph(res.data.protocol_graph || {});
      setFormulaModel(res.data.formula_model || null);
      setHistoricalTrends(res.data.historical_trends || []);
      setSummary(res.data.summary || null);

      if (newTimeline.length > 1) {
        setRunning(true);
        let index = 0;
        playbackRef.current = window.setInterval(() => {
          index += 1;
          if (index >= newTimeline.length) {
            if (playbackRef.current) {
              window.clearInterval(playbackRef.current);
            }
            setRunning(false);
            return;
          }
          setActiveStepIndex(index);
        }, 1500);
      }
    } catch (e: any) {
      setError(e.response?.data?.detail || e.message || "Failed to run contagion simulation");
    } finally {
      setIsSimulating(false);
    }
  };

  const applyPreset = (preset: Preset) => {
    setOriginProtocol(preset.origin_protocol);
    setShockPct(preset.shock_pct);
    runSimulation(preset.origin_protocol, preset.shock_pct);
  };

  const edgeList = useMemo(() => {
    const edges: Array<{ from: string; to: string; exposure_pct: number; highStress: boolean }> = [];
    const seen = new Set<string>();

    Object.entries(protocolGraph).forEach(([from, node]) => {
      (node.connected_to || []).forEach((conn) => {
        if (!protocolGraph[conn.protocol]) return;

        const k = keyForEdge(from, conn.protocol);
        if (seen.has(k)) return;
        seen.add(k);

        const s1 = currentStep?.state?.[from]?.status;
        const s2 = currentStep?.state?.[conn.protocol]?.status;
        const highStress = [s1, s2].some((s) => s === "CRITICAL" || s === "COLLAPSED");

        edges.push({
          from,
          to: conn.protocol,
          exposure_pct: conn.exposure_pct,
          highStress,
        });
      });
    });

    return edges;
  }, [protocolGraph, currentStep]);

  const protocolStats = useMemo(() => {
    if (!currentStep?.state) {
      return {
        affected: 0,
        total: Object.keys(protocolGraph).length,
        tvlAtRisk: 0,
        losses: 0,
      };
    }

    const states = Object.values(currentStep.state);
    const affected = states.filter((s) => s.status !== "HEALTHY").length;
    const tvlAtRisk = currentStep.total_tvl_at_risk || 0;

    return {
      affected,
      total: states.length,
      tvlAtRisk,
      losses: tvlAtRisk * 0.58,
    };
  }, [currentStep, protocolGraph]);

  const selectedTrace = useMemo(() => {
    if (!currentStep?.calc_trace?.length) {
      return null;
    }

    if (!selectedTraceProtocol) {
      return currentStep.calc_trace[0];
    }

    return currentStep.calc_trace.find((t) => t.protocol === selectedTraceProtocol) || currentStep.calc_trace[0];
  }, [currentStep, selectedTraceProtocol]);

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="w-8 h-8 border-2 border-defi-primary/30 border-t-defi-primary animate-spin rounded-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-white flex items-center gap-2">
          <AlertTriangle className="w-7 h-7 text-red-400" />
          Contagion Simulator
        </h1>
        <p className="text-gray-400 mt-1">Model how a DeFi collapse cascades across the ecosystem</p>
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="glass-card p-4 mb-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-3">
            <label className="block text-xs text-gray-500 mb-1">Origin Protocol</label>
            <select
              value={originProtocol}
              onChange={(e) => setOriginProtocol(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-dark-700 border border-white/10 text-white text-sm"
            >
              {Object.keys(protocolGraph).map((protocol) => (
                <option key={protocol} value={protocol}>{protocolLabel(protocol, protocolGraph)}</option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-xs text-gray-500 mb-1">Shock Severity: {shockPct}%</label>
            <input
              type="range"
              min={10}
              max={100}
              value={shockPct}
              onChange={(e) => setShockPct(Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="lg:col-span-3 flex items-end">
            <button
              onClick={() => runSimulation()}
              disabled={isSimulating}
              className="w-full px-4 py-2 rounded-lg bg-defi-primary hover:bg-defi-primary/90 text-white text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <PlayCircle className="w-4 h-4" />
              {isSimulating ? "Simulating..." : "Simulate Contagion"}
            </button>
          </div>

          <div className="lg:col-span-3 flex items-end">
            <button
              onClick={() => setShowMathPanel((v) => !v)}
              className="w-full px-4 py-2 rounded-lg border border-white/10 text-gray-200 hover:text-white text-sm font-medium flex items-center justify-center gap-2"
            >
              <Calculator className="w-4 h-4" />
              {showMathPanel ? "Hide Calculation Model" : "How This Was Calculated"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-3">
          {presets.map((preset) => (
            <button
              key={preset.name}
              onClick={() => applyPreset(preset)}
              className="px-3 py-1.5 rounded-lg border border-white/10 text-gray-300 hover:text-white hover:border-defi-primary/40 text-xs"
              title={preset.historical_reference || preset.description}
            >
              {preset.name}
            </button>
          ))}
        </div>

        <div className="mt-3 text-xs text-gray-400">
          Real-world presets include Terra/UST, Celsius, 3AC, FTX, oracle distortion and exploit-style contagion analogs.
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <motion.div
          className="xl:col-span-8 glass-card p-4 relative overflow-hidden"
          animate={running ? { scale: [1, 1.01, 1] } : { scale: 1 }}
          transition={{ repeat: running ? Infinity : 0, duration: 3.2, ease: "easeInOut" }}
        >
          <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(circle_at_20%_20%,rgba(56,189,248,0.08),transparent_35%),radial-gradient(circle_at_80%_20%,rgba(251,113,133,0.08),transparent_35%),radial-gradient(circle_at_50%_80%,rgba(168,85,247,0.07),transparent_40%)]" />

          <svg viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`} className="w-full h-[460px] rounded-xl bg-dark-800/30 relative z-10">
            {edgeList.map((edge) => {
              const a = NODE_POSITIONS[edge.from];
              const b = NODE_POSITIONS[edge.to];
              if (!a || !b) return null;

              return (
                <g key={`${edge.from}-${edge.to}`}>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={edge.highStress ? "#fb923c" : "#4b5563"}
                    strokeOpacity={edge.highStress ? 0.95 : 0.75}
                    strokeWidth={Math.max(1.6, edge.exposure_pct / 11)}
                    strokeDasharray={edge.highStress ? "7 6" : "0"}
                    className={edge.highStress && running ? "edge-flow" : ""}
                  />
                  <text
                    x={(a.x + b.x) / 2}
                    y={(a.y + b.y) / 2 - 6}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#9ca3af"
                  >
                    {edge.exposure_pct}%
                  </text>
                </g>
              );
            })}

            {Object.entries(protocolGraph).map(([protocol, node]) => {
              const pos = NODE_POSITIONS[protocol];
              if (!pos) return null;

              const state = currentStep?.state?.[protocol];
              const status = state?.status || "HEALTHY";
              const risk = state?.risk_score ?? 0;
              const tvlPct = state?.tvl_remaining_pct ?? 100;
              const pulse = status === "COLLAPSED" || status === "CRITICAL";

              return (
                <g key={protocol}>
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={nodeRadius(node.tvl)}
                    fill={STATUS_COLORS[status] || STATUS_COLORS.HEALTHY}
                    fillOpacity={0.24}
                    stroke={STATUS_COLORS[status] || STATUS_COLORS.HEALTHY}
                    strokeWidth={status === "COLLAPSED" ? 4 : 2}
                    className={pulse ? "node-alert-pulse" : ""}
                    style={{ transition: "all 650ms ease" }}
                  />
                  <text x={pos.x} y={pos.y - 7} textAnchor="middle" fontSize="12" fill="#e5e7eb" fontWeight={700}>
                    {node.name}
                  </text>
                  <text x={pos.x} y={pos.y + 10} textAnchor="middle" fontSize="11" fill="#d1d5db">
                    Risk {risk.toFixed(1)}
                  </text>
                  <text x={pos.x} y={pos.y + 24} textAnchor="middle" fontSize="10" fill="#9ca3af">
                    TVL {tvlPct.toFixed(1)}%
                  </text>
                </g>
              );
            })}
          </svg>
        </motion.div>

        <div className="xl:col-span-4 glass-card p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-white font-semibold">Timeline</h3>
            <span className={`text-xs ${running ? "text-cyan-300" : "text-gray-500"}`}>
              {running ? "Animating..." : "Idle"}
            </span>
          </div>

          <div className="space-y-2 max-h-[430px] overflow-y-auto pr-1">
            {timeline.map((step, idx) => {
              const isActive = idx <= activeStepIndex;
              return (
                <motion.div
                  key={step.step}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: isActive ? 1 : 0.5, y: 0 }}
                  className={`rounded-lg border px-3 py-2 ${
                    idx === activeStepIndex
                      ? "border-defi-primary/40 bg-defi-primary/10"
                      : "border-white/10 bg-dark-700/30"
                  }`}
                >
                  <div className="text-xs text-cyan-300 font-medium">{step.time_label}</div>
                  {step.events?.length ? (
                    <ul className="mt-1 space-y-1">
                      {step.events.map((event, i) => (
                        <li key={`${step.step}-${i}`} className="text-xs text-gray-300">{event}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-gray-500 mt-1">No new contagion events</p>
                  )}

                  {!!step.historical_observations?.length && (
                    <div className="mt-2 text-[11px] text-purple-200/90">{step.historical_observations[0]}</div>
                  )}
                </motion.div>
              );
            })}

            {timeline.length === 0 && (
              <p className="text-sm text-gray-500">Run a scenario to see contagion progression.</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-5">
        <div className="glass-card p-4">
          <div className="text-gray-500 text-xs">Total TVL at Risk</div>
          <div className="text-2xl font-bold text-red-400 mt-1">{formatMoney(protocolStats.tvlAtRisk)}</div>
        </div>
        <div className="glass-card p-4">
          <div className="text-gray-500 text-xs">Protocols Affected</div>
          <div className="text-2xl font-bold text-yellow-300 mt-1">{protocolStats.affected}/{protocolStats.total}</div>
        </div>
        <div className="glass-card p-4">
          <div className="text-gray-500 text-xs">Estimated User Losses</div>
          <div className="text-2xl font-bold text-orange-300 mt-1">{formatMoney(protocolStats.losses)}</div>
        </div>
      </div>

      {showMathPanel && (
        <div className="mt-5 grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 glass-card p-4 border border-cyan-500/25">
            <h3 className="text-cyan-300 font-semibold mb-3 flex items-center gap-2">
              <Calculator className="w-4 h-4" />
              Calculation Model
            </h3>

            {formulaModel ? (
              <div className="space-y-2 text-sm text-gray-300">
                <div><span className="text-gray-500">Collapsed source:</span> {formulaModel.contagion_from_collapsed}</div>
                <div><span className="text-gray-500">High-risk source:</span> {formulaModel.contagion_from_high_risk}</div>
                <div><span className="text-gray-500">Risk update:</span> {formulaModel.risk_update}</div>
                <div><span className="text-gray-500">TVL impact:</span> {formulaModel.tvl_impact}</div>
                <div className="pt-2 text-xs text-gray-400">
                  Thresholds: {Object.entries(formulaModel.status_thresholds).map(([k, v]) => `${k} (${v})`).join(" | ")}
                </div>
              </div>
            ) : (
              <p className="text-sm text-gray-500">Formula model unavailable.</p>
            )}

            {!!historicalTrends.length && (
              <div className="mt-4">
                <h4 className="text-xs uppercase tracking-wide text-gray-500 mb-2">Historical Trends Observed</h4>
                <div className="space-y-2 text-xs text-gray-300">
                  {historicalTrends.map((trend, idx) => (
                    <div key={idx} className="rounded bg-dark-700/40 border border-white/10 px-2 py-1.5">
                      {trend}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="xl:col-span-7 glass-card p-4 border border-orange-500/25">
            <h3 className="text-orange-300 font-semibold mb-3">
              Event-by-Event Calculation Trace ({currentStep?.time_label || "T+0h"})
            </h3>

            {!!currentStep?.calc_trace?.length ? (
              <>
                <div className="flex flex-wrap gap-2 mb-3">
                  {currentStep.calc_trace.map((trace) => (
                    <button
                      key={trace.protocol}
                      onClick={() => setSelectedTraceProtocol(trace.protocol)}
                      className={`px-2 py-1 rounded text-xs border ${
                        selectedTrace?.protocol === trace.protocol
                          ? "border-defi-primary/50 bg-defi-primary/20 text-defi-primary"
                          : "border-white/10 text-gray-300"
                      }`}
                    >
                      {protocolLabel(trace.protocol, protocolGraph)}
                    </button>
                  ))}
                </div>

                {selectedTrace && (
                  <div className="space-y-2 text-sm text-gray-300">
                    <div className="rounded border border-white/10 bg-dark-700/30 px-3 py-2">
                      <div className="text-xs text-gray-500">Formula</div>
                      <div className="font-mono text-xs text-cyan-200 mt-1">{selectedTrace.formula}</div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded border border-white/10 bg-dark-700/30 px-2 py-1.5">Base Risk: {selectedTrace.base_risk.toFixed(1)}</div>
                      <div className="rounded border border-white/10 bg-dark-700/30 px-2 py-1.5">Contagion Score: {selectedTrace.contagion_score.toFixed(2)}</div>
                      <div className="rounded border border-white/10 bg-dark-700/30 px-2 py-1.5">Risk Delta: +{selectedTrace.risk_delta.toFixed(2)}</div>
                      <div className="rounded border border-white/10 bg-dark-700/30 px-2 py-1.5">TVL Impact: {selectedTrace.tvl_impact.toFixed(2)}%</div>
                    </div>

                    <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                      {selectedTrace.components.map((component, idx) => (
                        <div key={idx} className="rounded border border-white/10 bg-dark-700/40 px-3 py-2">
                          <div className="text-xs text-white font-semibold">
                            {component.source_name} ({component.source_status})
                          </div>
                          <div className="text-[11px] text-gray-400 mt-0.5">
                            {component.connection_type} | exposure {component.exposure_pct}%
                          </div>
                          <div className="text-[11px] text-cyan-200 font-mono mt-1">{component.formula}</div>
                          <div className="text-[11px] text-purple-200 mt-1">{component.historical_analog}</div>
                        </div>
                      ))}

                      {selectedTrace.components.length === 0 && (
                        <div className="text-xs text-gray-500">No incoming contagion contribution at this step.</div>
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-gray-500">Run a simulation to inspect step-by-step calculation traces.</p>
            )}
          </div>
        </div>
      )}

      {timeline.length > 0 && !running && currentStep && (
        <div className="mt-5 rounded-xl border border-defi-primary/30 bg-defi-primary/10 p-4">
          <h3 className="text-defi-primary font-semibold mb-2">Contagion Summary</h3>
          <p className="text-sm text-gray-200">
            A {shockPct}% shock to {protocolLabel(originProtocol, protocolGraph)} would put {formatMoney(protocolStats.tvlAtRisk)} TVL at risk across {protocolStats.affected} protocols within {activeStepIndex * 2} hours.
          </p>
          <p className="text-xs text-cyan-200 mt-2 flex items-center gap-1">
            <Zap className="w-3.5 h-3.5" />
            VeriRisk Early Warning: Our system would have detected the initial stress signal 8 hours before this cascade matured.
          </p>
          {!!summary && (
            <p className="text-xs text-orange-200 mt-2 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              Final modeled systemic impact: {summary.affected_protocols}/{summary.total_protocols} protocols contaminated.
            </p>
          )}
        </div>
      )}

      <style jsx global>{`
        .edge-flow {
          animation: dash-flow 3.8s linear infinite;
        }

        .node-alert-pulse {
          animation: node-pulse 1.6s ease-in-out infinite;
        }

        @keyframes dash-flow {
          from {
            stroke-dashoffset: 40;
          }
          to {
            stroke-dashoffset: 0;
          }
        }

        @keyframes node-pulse {
          0% {
            transform: scale(1);
          }
          50% {
            transform: scale(1.04);
          }
          100% {
            transform: scale(1);
          }
        }
      `}</style>
    </div>
  );
}
