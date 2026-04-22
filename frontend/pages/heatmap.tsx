import { useEffect, useMemo, useState, useRef } from 'react';
import { useRouter } from 'next/router';
import axios from 'axios';
import { motion, AnimatePresence, useMotionValue, useSpring } from 'framer-motion';

type HeatmapItem = {
  pool_id: string;
  risk_score: number;
  tvl_millions: number;
  last_updated: string;
};

// ─── Risk utilities ─────────────────────────────────────────────────────────

type RiskTier = 'safe' | 'watch' | 'high' | 'critical';

function getRiskTier(score: number): RiskTier {
  if (score <= 40) return 'safe';
  if (score <= 65) return 'watch';
  if (score <= 80) return 'high';
  return 'critical';
}

const TIER_META: Record<RiskTier, {
  label: string;
  bg: string;
  border: string;
  text: string;
  accent: string;
  bar: string;
  dot: string;
  badge: string;
  glow: string;
}> = {
  safe: {
    label: 'SAFE',
    bg: 'bg-[#0a1a10]',
    border: 'border-[#1a4a28]',
    text: 'text-[#4ade80]',
    accent: 'text-[#86efac]',
    bar: 'bg-[#4ade80]',
    dot: 'bg-[#4ade80]',
    badge: 'bg-[#0d2a18] text-[#4ade80] border-[#1a4a28]',
    glow: '',
  },
  watch: {
    label: 'WATCH',
    bg: 'bg-[#1a1500]',
    border: 'border-[#4a3800]',
    text: 'text-[#facc15]',
    accent: 'text-[#fde68a]',
    bar: 'bg-[#facc15]',
    dot: 'bg-[#facc15]',
    badge: 'bg-[#2a2000] text-[#facc15] border-[#4a3800]',
    glow: '',
  },
  high: {
    label: 'HIGH',
    bg: 'bg-[#1a0d00]',
    border: 'border-[#5a2800]',
    text: 'text-[#fb923c]',
    accent: 'text-[#fed7aa]',
    bar: 'bg-[#fb923c]',
    dot: 'bg-[#fb923c]',
    badge: 'bg-[#2a1400] text-[#fb923c] border-[#5a2800]',
    glow: '',
  },
  critical: {
    label: 'CRIT',
    bg: 'bg-[#1a0606]',
    border: 'border-[#7f1d1d]',
    text: 'text-[#f87171]',
    accent: 'text-[#fca5a5]',
    bar: 'bg-[#f87171]',
    dot: 'bg-[#f87171]',
    badge: 'bg-[#2a0a0a] text-[#f87171] border-[#7f1d1d]',
    glow: 'shadow-[0_0_24px_rgba(239,68,68,0.2)]',
  },
};

function getTileSize(tvl: number): string {
  if (tvl < 50) return 'col-span-1 row-span-1';
  if (tvl <= 200) return 'col-span-2 row-span-1';
  return 'col-span-2 row-span-2';
}

function shortId(id: string): string {
  return id.length > 14 ? `${id.slice(0, 14)}…` : id;
}

function fmtTime(iso?: string): string {
  if (!iso) return '--:--:--';
  return new Date(iso).toLocaleTimeString('en-US', { hour12: false });
}

function fmtTvl(n: number): string {
  if (n >= 1000) return `$${(n / 1000).toFixed(1)}B`;
  return `$${n.toFixed(0)}M`;
}

// ─── Animated counter ────────────────────────────────────────────────────────

function AnimatedNumber({ value, decimals = 1 }: { value: number; decimals?: number }) {
  const mv = useMotionValue(value);
  const spring = useSpring(mv, { stiffness: 90, damping: 18 });
  const [display, setDisplay] = useState(value.toFixed(decimals));

  useEffect(() => { mv.set(value); }, [value]);
  useEffect(() => spring.on('change', (v) => setDisplay(v.toFixed(decimals))), [spring]);

  return <span>{display}</span>;
}

// ─── Spark bar ───────────────────────────────────────────────────────────────

function RiskBar({ score, tier }: { score: number; tier: RiskTier }) {
  const meta = TIER_META[tier];
  return (
    <div className="h-[3px] w-full rounded-full bg-white/10 overflow-hidden">
      <motion.div
        className={`h-full rounded-full ${meta.bar}`}
        initial={{ width: 0 }}
        animate={{ width: `${score}%` }}
        transition={{ duration: 0.8, ease: 'easeOut' }}
      />
    </div>
  );
}

// ─── Tile ─────────────────────────────────────────────────────────────────────

function HeatTile({ item, index, onClick }: { item: HeatmapItem; index: number; onClick: () => void }) {
  const tier = getRiskTier(item.risk_score);
  const meta = TIER_META[tier];
  const isCritical = tier === 'critical';

  return (
    <motion.button
      key={item.pool_id}
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: index * 0.012, duration: 0.22, ease: 'easeOut' }}
      whileHover={{ scale: 1.025, zIndex: 10 }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className={`
        group relative text-left rounded-xl border overflow-hidden cursor-pointer
        ${meta.bg} ${meta.border} ${meta.glow}
        transition-all duration-200
        min-h-[120px]
        ${getTileSize(item.tvl_millions)}
      `}
    >
      {/* Scan line shimmer on hover */}
      <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none overflow-hidden rounded-xl">
        <div className="absolute inset-0 bg-gradient-to-b from-white/[0.04] to-transparent" />
      </div>

      {/* Critical pulse ring */}
      {isCritical && (
        <span className="pointer-events-none absolute inset-0 rounded-xl border border-red-500/40 animate-pulse" />
      )}

      {/* Content */}
      <div className="relative z-10 flex flex-col h-full p-4 gap-3">
        {/* Top row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <span className={`text-[10px] font-mono tracking-[0.22em] font-semibold ${meta.text} opacity-70`}>
              {meta.label}
            </span>
            <span className="text-[13px] font-mono font-medium text-white/90 truncate max-w-[140px]">
              {shortId(item.pool_id)}
            </span>
          </div>
          <span className={`text-[11px] font-mono px-2 py-0.5 rounded border ${meta.badge} shrink-0`}>
            {fmtTvl(item.tvl_millions)}
          </span>
        </div>

        {/* Score */}
        <div className="flex-1 flex flex-col justify-end gap-2">
          <div className="flex items-baseline gap-1.5">
            <span className={`text-3xl font-mono font-black tabular-nums leading-none ${meta.text}`}>
              <AnimatedNumber value={item.risk_score} />
            </span>
            <span className="text-[10px] font-mono text-white/30 uppercase tracking-widest">/100</span>
          </div>
          <RiskBar score={item.risk_score} tier={tier} />
          <span className="text-[10px] font-mono text-white/30">{fmtTime(item.last_updated)}</span>
        </div>
      </div>

      {/* Hover tooltip */}
      <div className="pointer-events-none absolute left-2 top-2 hidden group-hover:flex flex-col gap-1 rounded-lg border border-white/10 bg-[#0c0c0c]/95 p-3 text-[11px] font-mono shadow-2xl backdrop-blur-sm z-20">
        <span className="text-white/60 uppercase tracking-wider text-[9px] mb-0.5">Pool ID</span>
        <span className="text-white text-xs">{item.pool_id}</span>
        <div className="border-t border-white/10 my-1" />
        <span className="text-white/60">Risk  <span className={`${meta.text} font-semibold`}>{item.risk_score.toFixed(1)}</span></span>
        <span className="text-white/60">TVL   <span className="text-white">{fmtTvl(item.tvl_millions)}</span></span>
        <span className="text-white/60">Time  <span className="text-white">{fmtTime(item.last_updated)}</span></span>
      </div>
    </motion.button>
  );
}

// ─── Ticker ───────────────────────────────────────────────────────────────────

function Ticker({ items }: { items: HeatmapItem[] }) {
  if (items.length === 0) return (
    <div className="text-[11px] font-mono text-white/20 tracking-wider">NO HIGH-RISK POOLS DETECTED</div>
  );

  const content = [...items, ...items];

  return (
    <div className="overflow-hidden w-full">
      <motion.div
        className="flex gap-8 whitespace-nowrap"
        animate={{ x: ['0%', '-50%'] }}
        transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
      >
        {content.map((item, i) => {
          const tier = getRiskTier(item.risk_score);
          const meta = TIER_META[tier];
          return (
            <span key={`${item.pool_id}-${i}`} className="inline-flex items-center gap-2 text-[11px] font-mono">
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dot} shrink-0`} />
              <span className="text-white/50">{item.pool_id}</span>
              <span className={`font-semibold ${meta.text}`}>{item.risk_score.toFixed(1)}</span>
            </span>
          );
        })}
      </motion.div>
    </div>
  );
}

// ─── Stat pill ────────────────────────────────────────────────────────────────

function StatPill({ count, tier }: { count: number; tier: RiskTier }) {
  const meta = TIER_META[tier];
  return (
    <div className={`flex items-center gap-3 rounded-lg border px-4 py-2.5 ${meta.bg} ${meta.border}`}>
      <span className={`text-[10px] font-mono tracking-[0.2em] uppercase ${meta.text} opacity-60`}>{meta.label}</span>
      <span className={`text-xl font-mono font-black tabular-nums ${meta.text}`}>{count}</span>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function HeatmapPage() {
  const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || 'http://localhost:8001';
  const router = useRouter();

  const [items, setItems] = useState<HeatmapItem[]>([]);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<'connecting' | 'live' | 'reconnecting'>('connecting');
  const tickRef = useRef(0);

  const wsUrl = useMemo(() => {
    if (API_URL.startsWith('https://')) return `${API_URL.replace('https://', 'wss://')}/ws/risk-feed`;
    return `${API_URL.replace('http://', 'ws://')}/ws/risk-feed`;
  }, [API_URL]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const fetchInitial = async () => {
      try {
        const res = await axios.get(`${API_URL}/api/risk/heatmap`);
        setItems(res.data || []);
        setLastUpdated(new Date().toISOString());
      } catch (err) {
        console.error('Heatmap fetch error', err);
      }
    };

    const connect = () => {
      setWsStatus('connecting');
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setWsStatus('live');
      ws.onmessage = (e) => {
        try {
          const payload = JSON.parse(e.data);
          if (Array.isArray(payload)) {
            setItems(payload);
            setLastUpdated(new Date().toISOString());
            tickRef.current += 1;
          }
        } catch {}
      };
      ws.onclose = () => {
        setWsStatus('reconnecting');
        reconnectTimer = setTimeout(connect, 4000);
      };
    };

    fetchInitial();
    connect();
    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [API_URL, wsUrl]);

  const stats = useMemo(() => ({
    critical: items.filter(i => i.risk_score > 80).length,
    high: items.filter(i => i.risk_score > 65 && i.risk_score <= 80).length,
    watch: items.filter(i => i.risk_score > 40 && i.risk_score <= 65).length,
    safe: items.filter(i => i.risk_score <= 40).length,
  }), [items]);

  const highRisk = useMemo(() => items.filter(i => i.risk_score > 65), [items]);
  const sorted = useMemo(() => [...items].sort((a, b) => b.risk_score - a.risk_score), [items]);

  return (
    <div className="min-h-screen bg-[#060608] text-white font-mono selection:bg-red-900/40">

      {/* Subtle grid background */}
      <div className="fixed inset-0 pointer-events-none opacity-[0.03]"
        style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '40px 40px' }}
      />

      <div className="relative max-w-[1600px] mx-auto px-5 py-6 space-y-4">

        {/* ── Header bar ──────────────────────────────────────────────── */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4
          border border-white/8 rounded-2xl bg-[#0c0c10]/80 backdrop-blur-md px-6 py-4">
          <div className="flex items-center gap-4">
            <div className="flex flex-col">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] tracking-[0.4em] uppercase text-white/30">RISK // MONITOR</span>
                <div className={`h-1.5 w-1.5 rounded-full ${
                  wsStatus === 'live' ? 'bg-green-400 shadow-[0_0_6px_#4ade80]' :
                  wsStatus === 'reconnecting' ? 'bg-yellow-400 animate-pulse' :
                  'bg-white/20 animate-pulse'
                }`} />
                <span className="text-[10px] tracking-wider uppercase text-white/20">
                  {wsStatus === 'live' ? 'LIVE' : wsStatus === 'reconnecting' ? 'RECONNECTING' : 'CONNECTING'}
                </span>
              </div>
              <h1 className="text-2xl lg:text-3xl font-black tracking-tight text-white">
                Live Risk Heatmap
              </h1>
            </div>
          </div>

          {/* Stat pills */}
          <div className="flex flex-wrap gap-2">
            <StatPill count={stats.safe} tier="safe" />
            <StatPill count={stats.watch} tier="watch" />
            <StatPill count={stats.high} tier="high" />
            <StatPill count={stats.critical} tier="critical" />
          </div>
        </div>

        {/* ── Ticker ──────────────────────────────────────────────────── */}
        <div className="border border-white/8 rounded-xl bg-[#0a0a0e]/80 px-4 py-2.5 flex items-center gap-4 overflow-hidden">
          <span className="text-[10px] tracking-[0.3em] uppercase text-white/25 shrink-0">HIGH RISK</span>
          <div className="w-px h-4 bg-white/10 shrink-0" />
          <Ticker items={highRisk} />
        </div>

        {/* ── Main content ─────────────────────────────────────────────── */}
        <div className="grid gap-4 xl:grid-cols-[1fr_260px]">

          {/* Heatmap grid */}
          <div className="border border-white/8 rounded-2xl bg-[#0a0a0e]/60 backdrop-blur-md p-4">

            {/* Legend */}
            <div className="flex items-center gap-5 mb-4 pb-3 border-b border-white/6">
              {(['safe', 'watch', 'high', 'critical'] as RiskTier[]).map((tier) => (
                <div key={tier} className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${TIER_META[tier].dot}`} />
                  <span className="text-[10px] uppercase tracking-wider text-white/40">{TIER_META[tier].label}</span>
                </div>
              ))}
              <span className="ml-auto text-[10px] text-white/20 tracking-wider">{items.length} POOLS · TILE SIZE ∝ TVL</span>
            </div>

            {/* Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 grid-flow-dense auto-rows-[120px] gap-2.5">
              <AnimatePresence>
                {sorted.map((item, index) => (
                  <HeatTile
                    key={item.pool_id}
                    item={item}
                    index={index}
                    onClick={() => router.push(`/protocols/${encodeURIComponent(item.pool_id)}`)}
                  />
                ))}
              </AnimatePresence>
            </div>

            {items.length === 0 && (
              <div className="flex flex-col items-center justify-center py-24 gap-3">
                <div className="h-8 w-8 rounded-full border-2 border-white/10 border-t-white/40 animate-spin" />
                <span className="text-[11px] tracking-[0.3em] uppercase text-white/20">AWAITING DATA FEED</span>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className="flex flex-col gap-4">

            {/* Market readout */}
            <div className="border border-white/8 rounded-2xl bg-[#0a0a0e]/80 backdrop-blur-md p-5">
              <div className="text-[10px] tracking-[0.3em] uppercase text-white/30 mb-4">MARKET READOUT</div>
              <div className="space-y-1">
                {[
                  { label: 'Pools monitored', value: items.length, color: 'text-white' },
                  { label: 'High-risk pools', value: items.filter(i => i.risk_score > 65).length, color: 'text-[#fb923c]' },
                  { label: 'Critical pools', value: stats.critical, color: 'text-[#f87171]' },
                  { label: 'Last refresh', value: lastUpdated ? fmtTime(lastUpdated) : '--:--:--', color: 'text-white/50', mono: true },
                ].map(row => (
                  <div key={row.label}
                    className="flex items-center justify-between py-2.5 border-b border-white/5 last:border-0">
                    <span className="text-[11px] text-white/40">{row.label}</span>
                    <span className={`text-[13px] font-mono font-semibold tabular-nums ${row.color}`}>{row.value}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Risk distribution bar */}
            <div className="border border-white/8 rounded-2xl bg-[#0a0a0e]/80 backdrop-blur-md p-5">
              <div className="text-[10px] tracking-[0.3em] uppercase text-white/30 mb-4">DISTRIBUTION</div>
              {items.length > 0 ? (
                <div className="space-y-3">
                  {([
                    { tier: 'safe' as RiskTier, count: stats.safe },
                    { tier: 'watch' as RiskTier, count: stats.watch },
                    { tier: 'high' as RiskTier, count: stats.high },
                    { tier: 'critical' as RiskTier, count: stats.critical },
                  ]).map(({ tier, count }) => {
                    const meta = TIER_META[tier];
                    const pct = items.length ? (count / items.length) * 100 : 0;
                    return (
                      <div key={tier} className="space-y-1.5">
                        <div className="flex justify-between text-[10px]">
                          <span className={`tracking-[0.2em] uppercase ${meta.text} opacity-70`}>{meta.label}</span>
                          <span className={`font-semibold ${meta.text}`}>{count}</span>
                        </div>
                        <div className="h-1 rounded-full bg-white/8 overflow-hidden">
                          <motion.div
                            className={`h-full rounded-full ${meta.bar}`}
                            initial={{ width: 0 }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.8, ease: 'easeOut' }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-white/20">No data</p>
              )}
            </div>

            {/* Top 5 risky */}
            <div className="border border-white/8 rounded-2xl bg-[#0a0a0e]/80 backdrop-blur-md p-5">
              <div className="text-[10px] tracking-[0.3em] uppercase text-white/30 mb-4">TOP RISK POOLS</div>
              <div className="space-y-0">
                {sorted.slice(0, 5).map((item, i) => {
                  const tier = getRiskTier(item.risk_score);
                  const meta = TIER_META[tier];
                  return (
                    <button
                      key={item.pool_id}
                      onClick={() => router.push(`/protocols/${encodeURIComponent(item.pool_id)}`)}
                      className="w-full flex items-center gap-3 py-2.5 border-b border-white/5 last:border-0 hover:bg-white/[0.02] -mx-1 px-1 rounded transition-colors"
                    >
                      <span className="text-[11px] text-white/20 w-4 shrink-0">{i + 1}</span>
                      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${meta.dot}`} />
                      <span className="text-[11px] text-white/60 truncate flex-1 text-left">{shortId(item.pool_id)}</span>
                      <span className={`text-[13px] font-mono font-black tabular-nums ${meta.text}`}>
                        {item.risk_score.toFixed(1)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}