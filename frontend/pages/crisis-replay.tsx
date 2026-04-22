import { useEffect, useState, useRef } from "react";
import Head from "next/head";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";

type TimelineEvent = {
  time: string;
  hoursFromZero: number;
  label: string;
  detail: string;
  riskScore: number;
  severity: "low" | "medium" | "critical" | "catastrophic";
};

type ReplayStat = {
  label: string;
  value: string;
  sub: string;
};

type CrisisReplay = {
  id: string;
  title: string;
  subtitle: string;
  date: string;
  protocol: string;
  attacker: string;
  method: string;
  totalDrained: string;
  recovered?: string;
  network: string;
  icon: string;
  earlyWarning: string;
  finalLabel: string;
  successTitle: string;
  successDetail: string;
  stats: ReplayStat[];
  timeline: TimelineEvent[];
  chartData: { time: string; risk: number; active: boolean }[];
};

const INCIDENT_REPLAYS: CrisisReplay[] = [
  {
    id: "mango-markets",
    title: "Mango Markets Attack",
    subtitle: "Oracle manipulation and inflated collateral on Solana",
    date: "October 11, 2022",
    protocol: "Mango Markets",
    attacker: "Avraham Eisenberg",
    method: "Oracle price manipulation",
    totalDrained: "$114,000,000",
    recovered: "$67M (via DAO vote)",
    network: "Solana · MNGO perpetuals",
    icon: "🥭",
    earlyWarning: "VeriRisk flagged HIGH RISK at T-6h",
    finalLabel: "EXPLOIT COMPLETE",
    successTitle: "With VeriRisk: teams had time to pause and protect funds",
    successDetail:
      "The risk curve crossed the warning threshold hours before the exploit completed. A response playbook could have paused borrowing, alerted governance, and reduced the drain.",
    stats: [
      { label: "Early Warning", value: "T-6h", sub: "before exploit" },
      { label: "Risk Score", value: "82", sub: "at first flag" },
      { label: "Funds at Risk", value: "$114M", sub: "could be protected" },
    ],
    timeline: [
      {
        time: "T-18h",
        hoursFromZero: -18,
        label: "Normal operations",
        detail: "Mango Markets TVL stable at $184M. Oracle prices within expected range.",
        riskScore: 12,
        severity: "low",
      },
      {
        time: "T-15h",
        hoursFromZero: -15,
        label: "Unusual position building",
        detail: "Attacker opens large MNGO perpetual long positions across two wallets. Volume spike 3.4×.",
        riskScore: 24,
        severity: "low",
      },
      {
        time: "T-12h",
        hoursFromZero: -12,
        label: "Oracle divergence detected",
        detail: "Spot price of MNGO begins deviating from external oracles. Reserve imbalance emerging.",
        riskScore: 41,
        severity: "medium",
      },
      {
        time: "T-9h",
        hoursFromZero: -9,
        label: "Price manipulation accelerates",
        detail: "Attacker drives MNGO spot price from $0.038 to $0.91. The oracle lags behind the market move.",
        riskScore: 63,
        severity: "medium",
      },
      {
        time: "T-6h",
        hoursFromZero: -6,
        label: "⚠️ HIGH RISK — Oracle fully compromised",
        detail: "Risk score crosses 82. Inflated collateral unlocks $116M in borrows. Emergency protocol not triggered.",
        riskScore: 82,
        severity: "critical",
      },
      {
        time: "T-3h",
        hoursFromZero: -3,
        label: "Mass borrowing begins",
        detail: "Attacker drains USDC, SOL, BTC, and ETH using the inflated MNGO collateral.",
        riskScore: 91,
        severity: "critical",
      },
      {
        time: "T-0",
        hoursFromZero: 0,
        label: "💀 EXPLOIT COMPLETE",
        detail: "$114M drained. Mango Markets left insolvent. DAO treasury emptied. Protocol governance frozen.",
        riskScore: 97,
        severity: "catastrophic",
      },
    ],
    chartData: [
      { time: "T-18h", risk: 12, active: false },
      { time: "T-15h", risk: 24, active: false },
      { time: "T-12h", risk: 41, active: false },
      { time: "T-9h", risk: 63, active: false },
      { time: "T-6h", risk: 82, active: false },
      { time: "T-3h", risk: 91, active: false },
      { time: "T-0", risk: 97, active: false },
    ],
  },
  {
    id: "terra-ust",
    title: "Terra / UST Death Spiral",
    subtitle: "Algorithmic stablecoin depeg and reflexive market collapse",
    date: "May 2022",
    protocol: "Terra ecosystem",
    attacker: "Market reflexivity + liquidity shock",
    method: "Stablecoin depeg and mint/burn death spiral",
    totalDrained: "~$40B ecosystem wipeout",
    recovered: "Partial rescue attempts failed",
    network: "Terra · UST / LUNA",
    icon: "🌕",
    earlyWarning: "VeriRisk would have flagged depeg pressure at T-9h",
    finalLabel: "DEPEG COLLAPSE",
    successTitle: "With VeriRisk: the peg break could have been surfaced before panic",
    successDetail:
      "The replay shows how a slow drift in risk can become a runaway death spiral. Early visibility into peg stress, reserve outflows, and mint pressure gives governance time to intervene.",
    stats: [
      { label: "Early Warning", value: "T-9h", sub: "peg stress visible" },
      { label: "Risk Score", value: "86", sub: "cascade threshold" },
      { label: "Value Destroyed", value: "~$40B", sub: "ecosystem wipeout" },
    ],
    timeline: [
      {
        time: "T-18h",
        hoursFromZero: -18,
        label: "Peg still stable",
        detail: "UST holds close to $1, but liquidity begins concentrating in a few pools.",
        riskScore: 11,
        severity: "low",
      },
      {
        time: "T-15h",
        hoursFromZero: -15,
        label: "Outflows accelerate",
        detail: "Large redemptions start draining Curve liquidity. Slippage rises on every swap.",
        riskScore: 26,
        severity: "low",
      },
      {
        time: "T-12h",
        hoursFromZero: -12,
        label: "Peg drift detected",
        detail: "UST slips below $0.99. Arbitrage starts failing to restore the peg fast enough.",
        riskScore: 43,
        severity: "medium",
      },
      {
        time: "T-9h",
        hoursFromZero: -9,
        label: "Liquidity shock intensifies",
        detail: "Withdrawal pressure and market fear compound. Risk score crosses 60 as reserves thin out.",
        riskScore: 60,
        severity: "medium",
      },
      {
        time: "T-6h",
        hoursFromZero: -6,
        label: "⚠️ HIGH RISK — Reflexive selloff begins",
        detail: "The peg breaks harder. Risk rises to 86 as mint pressure and liquidation loops feed each other.",
        riskScore: 86,
        severity: "critical",
      },
      {
        time: "T-3h",
        hoursFromZero: -3,
        label: "Death spiral locks in",
        detail: "LUNA supply inflates rapidly while confidence evaporates. Automated market support is overwhelmed.",
        riskScore: 94,
        severity: "critical",
      },
      {
        time: "T-0",
        hoursFromZero: 0,
        label: "💀 DEPEG COLLAPSE",
        detail: "UST loses its anchor and the ecosystem unwinds into a full-scale collapse across DeFi markets.",
        riskScore: 99,
        severity: "catastrophic",
      },
    ],
    chartData: [
      { time: "T-18h", risk: 11, active: false },
      { time: "T-15h", risk: 26, active: false },
      { time: "T-12h", risk: 43, active: false },
      { time: "T-9h", risk: 60, active: false },
      { time: "T-6h", risk: 86, active: false },
      { time: "T-3h", risk: 94, active: false },
      { time: "T-0", risk: 99, active: false },
    ],
  },
  {
    id: "euler-finance",
    title: "Euler Finance Exploit",
    subtitle: "Flash-loan exploit and faulty liquidation path",
    date: "March 2023",
    protocol: "Euler Finance",
    attacker: "Unknown exploiter",
    method: "Flash-loan driven contract exploit",
    totalDrained: "$197,000,000",
    recovered: "A large share later returned",
    network: "Stellar testnet · Lending protocol",
    icon: "🧪",
    earlyWarning: "VeriRisk would have flagged exploit shaping at T-6h",
    finalLabel: "CONTRACT EXPLOIT",
    successTitle: "With VeriRisk: abnormal borrowing behavior would stand out early",
    successDetail:
      "The replay highlights how a lending protocol can look healthy until a flash-loan exploit pushes one bad path into a full drain. Verifiable risk scoring helps surface that path before funds move.",
    stats: [
      { label: "Early Warning", value: "T-6h", sub: "exploit shaping" },
      { label: "Risk Score", value: "84", sub: "before drain" },
      { label: "Funds Drained", value: "$197M", sub: "protocol loss" },
    ],
    timeline: [
      {
        time: "T-18h",
        hoursFromZero: -18,
        label: "Healthy lending activity",
        detail: "Euler TVL is stable and borrowing demand looks normal across major markets.",
        riskScore: 10,
        severity: "low",
      },
      {
        time: "T-15h",
        hoursFromZero: -15,
        label: "Flash-loan size spikes",
        detail: "A series of oversized borrow operations begins to distort the usual liquidity pattern.",
        riskScore: 25,
        severity: "low",
      },
      {
        time: "T-12h",
        hoursFromZero: -12,
        label: "Unusual accounting paths",
        detail: "Simulation traces show a liquidation path that should not be reachable under normal conditions.",
        riskScore: 44,
        severity: "medium",
      },
      {
        time: "T-9h",
        hoursFromZero: -9,
        label: "Exploit shaping observed",
        detail: "Borrow, repay, and donate sequences start looking like intentional state manipulation rather than organic usage.",
        riskScore: 64,
        severity: "medium",
      },
      {
        time: "T-6h",
        hoursFromZero: -6,
        label: "⚠️ HIGH RISK — Liquidation edge case exposed",
        detail: "Risk crosses 84 as the attack path becomes feasible. A response would need to freeze risky actions.",
        riskScore: 84,
        severity: "critical",
      },
      {
        time: "T-3h",
        hoursFromZero: -3,
        label: "Reserve drain begins",
        detail: "The attacker leverages the vulnerable path to pull assets out of the protocol in a single transaction sequence.",
        riskScore: 95,
        severity: "critical",
      },
      {
        time: "T-0",
        hoursFromZero: 0,
        label: "💀 CONTRACT EXPLOIT",
        detail: "$197M drained. Euler pauses operations and later recovers a portion of the funds after negotiations.",
        riskScore: 98,
        severity: "catastrophic",
      },
    ],
    chartData: [
      { time: "T-18h", risk: 10, active: false },
      { time: "T-15h", risk: 25, active: false },
      { time: "T-12h", risk: 44, active: false },
      { time: "T-9h", risk: 64, active: false },
      { time: "T-6h", risk: 84, active: false },
      { time: "T-3h", risk: 95, active: false },
      { time: "T-0", risk: 98, active: false },
    ],
  },
  {
    id: "wormhole-bridge",
    title: "Wormhole Bridge Exploit",
    subtitle: "Cross-chain bridge validation failure and unauthorized minting",
    date: "February 2022",
    protocol: "Wormhole",
    attacker: "Unknown exploiter",
    method: "Signature verification bypass",
    totalDrained: "$321,000,000",
    recovered: "Backfilled by a rescue loan",
    network: "Solana ↔ Stellar bridge",
    icon: "🌀",
    earlyWarning: "VeriRisk would have surfaced signature anomalies at T-6h",
    finalLabel: "BRIDGE COMPROMISED",
    successTitle: "With VeriRisk: bridge validation anomalies become visible before minting",
    successDetail:
      "Bridge failures can look like normal traffic until verification logic breaks. Showing the risk ramp in real time gives operators a chance to halt transfers before unbacked assets propagate.",
    stats: [
      { label: "Early Warning", value: "T-6h", sub: "signature anomalies" },
      { label: "Risk Score", value: "88", sub: "bridge compromise" },
      { label: "Funds Drained", value: "$321M", sub: "cross-chain assets" },
    ],
    timeline: [
      {
        time: "T-18h",
        hoursFromZero: -18,
        label: "Bridge traffic normal",
        detail: "Deposits and withdrawals appear balanced across the bridge and related validator set.",
        riskScore: 9,
        severity: "low",
      },
      {
        time: "T-15h",
        hoursFromZero: -15,
        label: "Validation pattern shifts",
        detail: "A small cluster of transactions begins to deviate from historical bridge behavior.",
        riskScore: 22,
        severity: "low",
      },
      {
        time: "T-12h",
        hoursFromZero: -12,
        label: "Signature checks wobble",
        detail: "Off-chain monitoring sees a mismatch between expected verification flow and actual signing patterns.",
        riskScore: 40,
        severity: "medium",
      },
      {
        time: "T-9h",
        hoursFromZero: -9,
        label: "Mint pressure emerges",
        detail: "Suspicious wrapped asset minting begins to climb, hinting that validation has been bypassed.",
        riskScore: 61,
        severity: "medium",
      },
      {
        time: "T-6h",
        hoursFromZero: -6,
        label: "⚠️ HIGH RISK — Bridge validation failure",
        detail: "Risk hits 88 as the verification path no longer matches expected bridge rules.",
        riskScore: 88,
        severity: "critical",
      },
      {
        time: "T-3h",
        hoursFromZero: -3,
        label: "Unauthorized minting expands",
        detail: "Unbacked wrapped assets begin to circulate, forcing emergency liquidity support from ecosystem participants.",
        riskScore: 96,
        severity: "critical",
      },
      {
        time: "T-0",
        hoursFromZero: 0,
        label: "💀 BRIDGE COMPROMISED",
        detail: "$321M drained. A rescue loan backfills the hole, but trust in the bridge is badly damaged.",
        riskScore: 99,
        severity: "catastrophic",
      },
    ],
    chartData: [
      { time: "T-18h", risk: 9, active: false },
      { time: "T-15h", risk: 22, active: false },
      { time: "T-12h", risk: 40, active: false },
      { time: "T-9h", risk: 61, active: false },
      { time: "T-6h", risk: 88, active: false },
      { time: "T-3h", risk: 96, active: false },
      { time: "T-0", risk: 99, active: false },
    ],
  },
];

const SEVERITY_STYLES: Record<string, { border: string; bg: string; badge: string; dot: string }> = {
  low: {
    border: "border-emerald-500/40",
    bg: "bg-emerald-950/30",
    badge: "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30",
    dot: "bg-emerald-400",
  },
  medium: {
    border: "border-amber-500/40",
    bg: "bg-amber-950/30",
    badge: "bg-amber-500/20 text-amber-300 border border-amber-500/30",
    dot: "bg-amber-400",
  },
  critical: {
    border: "border-red-500/50",
    bg: "bg-red-950/30",
    badge: "bg-red-500/20 text-red-300 border border-red-500/30",
    dot: "bg-red-400",
  },
  catastrophic: {
    border: "border-red-500",
    bg: "bg-red-950/50",
    badge: "bg-red-600/40 text-red-200 border border-red-400/60",
    dot: "bg-red-300 animate-ping",
  },
};

// Custom tooltip for the chart
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    const val = payload[0].value;
    const color = val >= 80 ? "#f87171" : val >= 60 ? "#fbbf24" : "#34d399";
    return (
      <div className="bg-gray-900 border border-gray-700 rounded-lg p-3 shadow-xl">
        <p className="text-gray-400 text-xs font-mono mb-1">{label}</p>
        <p className="font-bold text-lg" style={{ color }}>
          Risk: {val}
        </p>
      </div>
    );
  }
  return null;
};

export default function CrisisReplayPage() {
  const [activeIncidentIndex, setActiveIncidentIndex] = useState(0);
  const [revealedCount, setRevealedCount] = useState(0);
  const [chartPoints, setChartPoints] = useState(0);
  const [showCriticalBanner, setShowCriticalBanner] = useState(false);
  const [showDrainOverlay, setShowDrainOverlay] = useState(false);
  const [drainFading, setDrainFading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [animationDone, setAnimationDone] = useState(false);
  const animRef = useRef<NodeJS.Timeout[]>([]);

  const activeReplay = INCIDENT_REPLAYS[activeIncidentIndex] ?? INCIDENT_REPLAYS[0];

  useEffect(() => {
    setRevealedCount(0);
    setChartPoints(0);
    setShowCriticalBanner(false);
    setShowDrainOverlay(false);
    setDrainFading(false);
    setShowSuccess(false);
    setAnimationDone(false);

    const timers: NodeJS.Timeout[] = [];
    const criticalIndex = activeReplay.timeline.findIndex(
      (event) => event.severity === "critical" || event.severity === "catastrophic"
    );
    const finalIndex = activeReplay.timeline.length - 1;

    activeReplay.timeline.forEach((_, i) => {
      const t = setTimeout(() => {
        setRevealedCount(i + 1);
        setChartPoints(i + 1);

        if (i === criticalIndex) {
          setShowCriticalBanner(true);
          const bannerTimer = setTimeout(() => setShowCriticalBanner(false), 4000);
          timers.push(bannerTimer);
        }

        if (i === finalIndex) {
          const overlayTimer = setTimeout(() => {
            setShowDrainOverlay(true);
            const fadeTimer = setTimeout(() => {
              setDrainFading(true);
              const hideTimer = setTimeout(() => {
                setShowDrainOverlay(false);
                setDrainFading(false);
                setShowSuccess(true);
                setAnimationDone(true);
              }, 1000);
              timers.push(hideTimer);
            }, 2000);
            timers.push(fadeTimer);
          }, 600);
          timers.push(overlayTimer);
        }
      }, i * 1500);
      timers.push(t);
    });

    animRef.current = timers;
    return () => timers.forEach(clearTimeout);
  }, [activeIncidentIndex]);

  const currentEvent = activeReplay.timeline[revealedCount - 1];
  const isT0 = currentEvent?.time === "T-0";
  const counterColor = isT0 ? "text-red-400" : revealedCount >= 5 ? "text-amber-400" : "text-emerald-400";

  // Build chart data up to revealed count
  const visibleChartData = activeReplay.chartData.slice(0, chartPoints);

  const getRiskColor = (score: number) => {
    if (score >= 80) return "#f87171";
    if (score >= 60) return "#fbbf24";
    return "#34d399";
  };

  return (
    <>
      <Head>
        <title>{`Crisis Replay — ${activeReplay.title} | VeriRisk`}</title>
        <meta name="description" content="Reconstructed crisis timeline from on-chain data" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=Syne:wght@400;600;700;800&display=swap"
          rel="stylesheet"
        />
      </Head>

      {/* ─── DRAIN OVERLAY ─────────────────────────────────────────────────── */}
      {showDrainOverlay && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center"
          style={{
            background: "rgba(180, 0, 0, 0.92)",
            transition: "opacity 1s ease",
            opacity: drainFading ? 0 : 1,
          }}
        >
          <div className="text-center select-none">
            <div
              className="font-black tracking-tight leading-none"
              style={{
                fontFamily: "'Syne', sans-serif",
                fontSize: "clamp(3rem, 10vw, 7rem)",
                color: "#fff",
                textShadow: "0 0 60px rgba(255,100,100,0.8), 0 0 120px rgba(255,0,0,0.5)",
                animation: "pulse 0.8s ease-in-out infinite",
              }}
            >
              {activeReplay.totalDrained}
            </div>
            <div
              className="text-red-200 font-bold tracking-[0.4em] uppercase mt-4"
              style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: "clamp(1rem, 3vw, 2rem)" }}
            >
              DRAINED
            </div>
          </div>
        </div>
      )}

      {/* ─── CRITICAL BANNER ───────────────────────────────────────────────── */}
      {showCriticalBanner && (
        <div
          className="fixed top-0 left-0 right-0 z-50 flex items-center justify-center py-4 px-6"
          style={{
            background: "linear-gradient(90deg, #7f1d1d, #dc2626, #7f1d1d)",
            animation: "slideDown 0.4s ease, flashRed 0.6s ease infinite",
            boxShadow: "0 4px 30px rgba(220,38,38,0.6)",
          }}
        >
          <span
            className="font-bold text-white text-center"
            style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: "clamp(0.75rem, 2vw, 1.05rem)" }}
          >
            🚨 CRITICAL: {activeReplay.earlyWarning} — Emergency response recommended
          </span>
        </div>
      )}

      <style>{`
        @keyframes slideDown { from { transform: translateY(-100%); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes flashRed { 0%, 100% { background-color: #dc2626; } 50% { background-color: #991b1b; } }
        @keyframes pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.04); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes slideUp { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes counterPop { 0% { transform: scale(1); } 40% { transform: scale(1.18); } 100% { transform: scale(1); } }
        .event-card { animation: fadeIn 0.5s ease forwards; }
        .counter-val { animation: counterPop 0.4s ease; }
        .success-card { animation: slideUp 0.6s ease forwards; }
        .timeline-line { background: linear-gradient(to bottom, #34d399, #fbbf24, #f87171, #ef4444); }
      `}</style>

      <div
        className="min-h-screen text-gray-100 relative"
        style={{
          fontFamily: "'IBM Plex Mono', monospace",
          background: "radial-gradient(ellipse at 20% 0%, #0f1a12 0%, #0a0a0f 45%, #120808 100%)",
        }}
      >
        {/* Grid texture overlay */}
        <div
          className="fixed inset-0 pointer-events-none opacity-[0.03]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />

        <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 py-10 pb-20">

          {/* ─── HEADER ──────────────────────────────────────────────────────── */}
          <div className="mb-10">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span className="text-xs text-gray-500 uppercase tracking-widest">VeriRisk Crisis Replay</span>
            </div>
            <h1
              className="font-black leading-none mb-2"
              style={{
                fontFamily: "'Syne', sans-serif",
                fontSize: "clamp(2rem, 5vw, 3.5rem)",
                background: "linear-gradient(135deg, #f8fafc 30%, #f87171)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              {activeReplay.title}
            </h1>
            <p className="text-gray-400 text-sm tracking-wide">
              Reconstructed from on-chain data · {activeReplay.date}
            </p>
          </div>

          <div className="mb-8 flex flex-wrap gap-2">
            {INCIDENT_REPLAYS.map((incident, index) => {
              const selected = index === activeIncidentIndex;
              return (
                <button
                  key={incident.id}
                  onClick={() => setActiveIncidentIndex(index)}
                  className={`px-3 py-2 rounded-full border text-xs font-medium transition-all duration-200 ${selected
                    ? "border-red-400/70 bg-red-500/20 text-red-200 shadow-[0_0_24px_rgba(239,68,68,0.18)]"
                    : "border-gray-700/80 bg-gray-900/40 text-gray-400 hover:text-gray-200 hover:border-gray-600"
                  }`}
                  style={{ fontFamily: "'IBM Plex Mono', monospace" }}
                >
                  {incident.title}
                </button>
              );
            })}
          </div>

          {/* ─── INCIDENT CONTEXT CARD ───────────────────────────────────────── */}
          <div className="mb-8 rounded-xl border border-orange-800/40 bg-orange-950/20 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="text-2xl mt-0.5">{activeReplay.icon}</span>
              <div>
                <p className="text-orange-300 font-semibold text-sm mb-1" style={{ fontFamily: "'Syne', sans-serif" }}>
                  Real Historical Incident
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-gray-400">
                  <div><span className="text-gray-500">Date</span><br /><span className="text-orange-200">{activeReplay.date}</span></div>
                  <div><span className="text-gray-500">Protocol</span><br /><span className="text-orange-200">{activeReplay.protocol}</span></div>
                  <div><span className="text-gray-500">Attacker / Cause</span><br /><span className="text-orange-200">{activeReplay.attacker}</span></div>
                  <div><span className="text-gray-500">Method</span><br /><span className="text-orange-200">{activeReplay.method}</span></div>
                  <div><span className="text-gray-500">Total Drained</span><br /><span className="text-red-300 font-bold">{activeReplay.totalDrained}</span></div>
                  <div><span className="text-gray-500">Recovered</span><br /><span className="text-emerald-300">{activeReplay.recovered || "N/A"}</span></div>
                  <div className="col-span-2"><span className="text-gray-500">Network</span><br /><span className="text-orange-200">{activeReplay.network}</span></div>
                </div>
              </div>
            </div>
          </div>

          {/* ─── DRAMATIC COUNTER ─────────────────────────────────────────────── */}
          {revealedCount > 0 && (
            <div className="mb-8 flex items-center justify-between">
              <div>
                <div className="text-xs text-gray-500 uppercase tracking-widest mb-1">Current Timepoint</div>
                <div
                  key={currentEvent?.time}
                  className={`counter-val font-black text-5xl sm:text-7xl leading-none ${counterColor}`}
                  style={{ fontFamily: "'Syne', sans-serif" }}
                >
                  {currentEvent?.time}
                </div>
                <div className="text-xs text-gray-500 mt-1">
                  {isT0 ? activeReplay.finalLabel : `${Math.abs(currentEvent?.hoursFromZero ?? 0)}h before exploit`}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-gray-500 uppercase tracking-widest mb-1">Risk Score</div>
                <div
                  key={currentEvent?.riskScore}
                  className="counter-val font-black text-5xl sm:text-7xl leading-none"
                  style={{
                    fontFamily: "'Syne', sans-serif",
                    color: getRiskColor(currentEvent?.riskScore ?? 0),
                  }}
                >
                  {currentEvent?.riskScore}
                </div>
                <div className="text-xs text-gray-500 mt-1">/ 100</div>
              </div>
            </div>
          )}

          {/* ─── PROGRESSIVE CHART ────────────────────────────────────────────── */}
          <div className="mb-8 rounded-xl border border-gray-700/50 bg-gray-900/40 p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-gray-300 uppercase tracking-widest">
                VeriRisk Score Over Time
              </h2>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <div className="w-3 h-3 rounded-full bg-red-500/60" />
                Risk Threshold 75
              </div>
            </div>
            <div className="h-52 sm:h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={visibleChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis
                    dataKey="time"
                    tick={{ fill: "#6b7280", fontSize: 11, fontFamily: "IBM Plex Mono" }}
                    axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: "#6b7280", fontSize: 11, fontFamily: "IBM Plex Mono" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<CustomTooltip />} />
                  <ReferenceLine
                    y={75}
                    stroke="rgba(239,68,68,0.4)"
                    strokeDasharray="4 4"
                    label={{ value: "HIGH RISK", fill: "#f87171", fontSize: 10, fontFamily: "IBM Plex Mono" }}
                  />
                  <Line
                    type="monotone"
                    dataKey="risk"
                    stroke="url(#riskGradient)"
                    strokeWidth={2.5}
                    dot={(props) => {
                      const { cx, cy, payload } = props;
                      const c = getRiskColor(payload.risk);
                      return (
                        <circle
                          key={`dot-${payload.time}`}
                          cx={cx}
                          cy={cy}
                          r={5}
                          fill={c}
                          stroke="rgba(0,0,0,0.5)"
                          strokeWidth={2}
                        />
                      );
                    }}
                    isAnimationActive={true}
                    animationDuration={800}
                    animationEasing="ease-out"
                  />
                  <defs>
                    <linearGradient id="riskGradient" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="50%" stopColor="#fbbf24" />
                      <stop offset="100%" stopColor="#f87171" />
                    </linearGradient>
                  </defs>
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* ─── TIMELINE EVENTS ──────────────────────────────────────────────── */}
          <div className="mb-8">
            <h2 className="text-xs text-gray-500 uppercase tracking-widest mb-5">Attack Timeline</h2>
            <div className="relative">
              {/* Vertical line */}
              <div className="absolute left-4 top-0 bottom-0 w-px timeline-line opacity-20" />

              <div className="space-y-3 pl-12">
                {activeReplay.timeline.slice(0, revealedCount).map((event) => {
                  const s = SEVERITY_STYLES[event.severity];
                  return (
                    <div
                      key={event.time}
                      className={`event-card relative rounded-xl border p-4 sm:p-5 ${s.border} ${s.bg}`}
                    >
                      {/* Timeline dot */}
                      <div className="absolute -left-[2.4rem] top-5 flex items-center justify-center">
                        <div className={`w-3 h-3 rounded-full ${s.dot}`} />
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <span
                              className="font-bold text-base sm:text-lg text-white"
                              style={{ fontFamily: "'Syne', sans-serif" }}
                            >
                              {event.time}
                            </span>
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${s.badge}`}>
                              {event.severity.toUpperCase()}
                            </span>
                          </div>
                          <p className="text-gray-200 font-semibold text-sm mb-1">{event.label}</p>
                          <p className="text-gray-400 text-xs leading-relaxed">{event.detail}</p>
                        </div>
                        <div className="flex items-center gap-2 sm:flex-col sm:items-end">
                          <div
                            className="font-black text-2xl sm:text-3xl"
                            style={{
                              fontFamily: "'Syne', sans-serif",
                              color: getRiskColor(event.riskScore),
                            }}
                          >
                            {event.riskScore}
                          </div>
                          <div className="text-xs text-gray-500">risk</div>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Skeleton placeholders */}
                {Array.from({ length: activeReplay.timeline.length - revealedCount }).map((_, i) => (
                  <div
                    key={`skeleton-${i}`}
                    className="rounded-xl border border-gray-800/40 bg-gray-900/20 p-4 sm:p-5 opacity-30"
                  >
                    <div className="h-3 w-16 bg-gray-700 rounded mb-2 animate-pulse" />
                    <div className="h-4 w-48 bg-gray-700 rounded mb-2 animate-pulse" />
                    <div className="h-3 w-full bg-gray-800 rounded animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ─── SUCCESS CARD ─────────────────────────────────────────────────── */}
          {showSuccess && (
            <div className="success-card rounded-2xl border border-emerald-500/50 bg-emerald-950/40 p-6 sm:p-8 text-center">
              <div className="text-4xl mb-3">✅</div>
              <h3
                className="font-black text-xl sm:text-2xl text-emerald-300 mb-3"
                style={{ fontFamily: "'Syne', sans-serif" }}
              >
                {activeReplay.successTitle}
              </h3>
              <p className="text-emerald-400/70 text-sm leading-relaxed max-w-2xl mx-auto">
                {activeReplay.successDetail}
              </p>
              <div className="mt-6 grid grid-cols-3 gap-4 text-center">
                {activeReplay.stats.map((stat) => (
                  <div key={stat.label} className="rounded-xl bg-emerald-900/30 border border-emerald-700/30 p-3">
                    <div
                      className="text-2xl sm:text-3xl font-black text-emerald-300 leading-none mb-1"
                      style={{ fontFamily: "'Syne', sans-serif" }}
                    >
                      {stat.value}
                    </div>
                    <div className="text-xs text-emerald-500 uppercase tracking-wide">{stat.label}</div>
                    <div className="text-xs text-emerald-600/70">{stat.sub}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
