import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Copy, ExternalLink, Plus, RefreshCw, Search, X } from "lucide-react";
const STELLAR_NETWORK = process.env.NEXT_PUBLIC_STELLAR_NETWORK || "testnet";

function getStellarAddressUrl(address: string): string {
  return `https://stellar.expert/explorer/${STELLAR_NETWORK}/account/${address}`;
}
const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || "http://localhost:8001";

type RiskLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
type ActivityType = "LARGE_WITHDRAWAL" | "CONTRACT_INTERACTION" | "FUND_MOVEMENT" | "DORMANT";

interface WatchdogWallet {
  address: string;
  label: string;
  risk_level: RiskLevel;
  associated_protocols: string[];
  last_activity_minutes_ago: number;
  activity_type: ActivityType;
  amount_usd: number;
  associated_protocol: string;
  risk_signal: string;
  description: string;
  active_threat: boolean;
  status: string;
  priority: string;
}

interface WatchdogResponse {
  wallets: WatchdogWallet[];
  stats: {
    wallets_monitored: number;
    active_threats: number;
    alerts_today: number;
    high_risk_activity: number;
    last_scan: string;
  };
  top_banner: string | null;
  mode?: "demo" | "simulation";
  tx_type_options?: string[];
  simulation_events?: Array<{
    event_id: string;
    address: string;
    tx_type: string;
    amount_usd: number;
    protocol: string;
    actor: string;
    timestamp: string;
  }>;
}

const RISK_BADGES: Record<RiskLevel, string> = {
  CRITICAL: "bg-red-500/20 text-red-300 border border-red-500/40",
  HIGH: "bg-orange-500/20 text-orange-300 border border-orange-500/40",
  MEDIUM: "bg-yellow-500/20 text-yellow-300 border border-yellow-500/40",
  LOW: "bg-green-500/20 text-green-300 border border-green-500/40",
};

const ACTIVITY_COLORS: Record<ActivityType, string> = {
  LARGE_WITHDRAWAL: "bg-red-400",
  FUND_MOVEMENT: "bg-orange-400",
  CONTRACT_INTERACTION: "bg-blue-400",
  DORMANT: "bg-gray-500",
};

function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function protocolLabel(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function WalletWatchdogPage() {
  const [data, setData] = useState<WatchdogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastScanEpochMs, setLastScanEpochMs] = useState<number>(Date.now());
  const [secondsSinceScan, setSecondsSinceScan] = useState(0);
  const [showModal, setShowModal] = useState(false);
  const [addressInput, setAddressInput] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [mode, setMode] = useState<"demo" | "simulation">("simulation");
  const [simAddress, setSimAddress] = useState("");
  const [simType, setSimType] = useState("WITHDRAW");
  const [simAmount, setSimAmount] = useState("2500000");
  const [simProtocol, setSimProtocol] = useState("aave_v3_mainnet");
  const [simulating, setSimulating] = useState(false);

  const fetchWatchdog = async (showLoader = false) => {
    if (showLoader) {
      setLoading(true);
    }
    try {
      const res = await axios.get<WatchdogResponse>(`${API_URL}/api/wallet-watchdog?mode=${mode}`, { timeout: 10000 });
      setData(res.data);
      setLastScanEpochMs(Date.now());
      setSecondsSinceScan(0);
      setError(null);
    } catch (e: any) {
      setError(e.response?.data?.detail || e.message || "Failed to load wallet watchdog feed");
    } finally {
      if (showLoader) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchWatchdog(true);

    const refreshInterval = setInterval(() => {
      fetchWatchdog(false);
    }, 20000);

    return () => {
      clearInterval(refreshInterval);
    };
  }, [mode]);

  useEffect(() => {
    const scanTicker = setInterval(() => {
      setSecondsSinceScan(Math.max(0, Math.floor((Date.now() - lastScanEpochMs) / 1000)));
    }, 1000);

    return () => clearInterval(scanTicker);
  }, [lastScanEpochMs]);

  const largeWithdrawal = useMemo(
    () => data?.wallets?.find((w) => w.activity_type === "LARGE_WITHDRAWAL") || null,
    [data]
  );

  const onCopy = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setToast("Wallet address copied");
      setTimeout(() => setToast(null), 1800);
    } catch {
      setToast("Copy failed");
      setTimeout(() => setToast(null), 1800);
    }
  };

  const onAddWallet = async () => {
    const stellarAddressRegex = /^G[A-Z2-7]{55}$/;
    const normalizedAddress = addressInput.trim().toUpperCase();
    if (!stellarAddressRegex.test(normalizedAddress)) {
      setToast("Invalid Stellar address format. Expected G... (56 chars)");
      setTimeout(() => setToast(null), 2500);
      return;
    }

    setAdding(true);
    try {
      const res = await axios.post(`${API_URL}/api/wallet-watchdog/add`, {
        address: normalizedAddress,
        label: labelInput.trim(),
      });
      setToast(res.data.message || "Wallet added to watchlist");
      setAddressInput("");
      setLabelInput("");
      setShowModal(false);
      await fetchWatchdog(false);
      setTimeout(() => setToast(null), 2500);
    } catch (e: any) {
      setToast(e.response?.data?.detail || "Failed to add wallet");
      setTimeout(() => setToast(null), 2500);
    } finally {
      setAdding(false);
    }
  };

  const onInjectSimulation = async () => {
    setSimulating(true);
    try {
      await axios.post(`${API_URL}/api/wallet-watchdog/simulate-transaction`, {
        address: effectiveSimAddress,
        tx_type: simType,
        amount_usd: Number(simAmount),
        protocol: simProtocol.trim() || "uniswap_v3_mainnet",
        actor: "hacker",
      });
      setToast("Simulation transaction injected. Watchdog rescanning...");
      await fetchWatchdog(false);
      setTimeout(() => setToast(null), 2500);
    } catch (e: any) {
      setToast(e.response?.data?.detail || "Failed to inject simulation transaction");
      setTimeout(() => setToast(null), 2500);
    } finally {
      setSimulating(false);
    }
  };

  const onResetSimulation = async () => {
    try {
      await axios.post(`${API_URL}/api/wallet-watchdog/reset-simulation`);
      setToast("Simulation timeline reset");
      await fetchWatchdog(false);
      setTimeout(() => setToast(null), 2500);
    } catch (e: any) {
      setToast(e.response?.data?.detail || "Failed to reset simulation");
      setTimeout(() => setToast(null), 2500);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="w-8 h-8 border-2 border-defi-primary/30 border-t-defi-primary animate-spin rounded-full" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        <div className="glass-card p-6 border border-red-500/30 bg-red-500/10 text-red-300">
          <div className="flex items-center gap-2 mb-2">
            <AlertTriangle className="w-5 h-5" />
            <span className="font-semibold">Wallet Watchdog Error</span>
          </div>
          <p className="text-sm">{error}</p>
          <button
            onClick={() => fetchWatchdog(true)}
            className="mt-4 px-4 py-2 rounded-lg bg-defi-primary text-white text-sm"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const wallets = data?.wallets || [];
  const stats = data?.stats;
  const txTypeOptions = data?.tx_type_options || ["WITHDRAW", "TRANSFER", "CONTRACT_CALL", "FLASH_LOAN"];
  const simulationEvents = data?.simulation_events || [];

  const effectiveSimAddress = simAddress || wallets[0]?.address || "";

  return (
    <div className="container mx-auto px-4 py-8 max-w-6xl">
      <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-white flex items-center gap-2">
            <Search className="w-7 h-7 text-defi-primary" />
            🔍 Wallet Watchdog
          </h1>
          <p className="text-gray-400 mt-1">Real-time monitoring of high-risk wallet activity</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-white/10 overflow-hidden">
            <button
              onClick={() => setMode("simulation")}
              className={`px-3 py-2 text-xs ${mode === "simulation" ? "bg-defi-primary text-white" : "text-gray-300 bg-dark-700"}`}
            >
              Simulation Lab
            </button>
            <button
              onClick={() => setMode("demo")}
              className={`px-3 py-2 text-xs ${mode === "demo" ? "bg-defi-primary text-white" : "text-gray-300 bg-dark-700"}`}
            >
              Demo Feed
            </button>
          </div>
          <button
            onClick={() => fetchWatchdog(false)}
            className="px-3 py-2 rounded-lg border border-white/10 text-gray-300 hover:text-white hover:border-white/20 text-sm flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
          <button
            onClick={() => setShowModal(true)}
            className="px-3 py-2 rounded-lg bg-defi-primary hover:bg-defi-primary/90 text-white text-sm flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> Add Wallet
          </button>
        </div>
      </div>

      {mode === "simulation" && (
        <div className="glass-card p-4 mb-5 border border-cyan-500/25 bg-cyan-500/5">
          <div className="text-sm text-cyan-300 font-semibold mb-3">Interactive Attack Simulation</div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
            <select
              value={effectiveSimAddress}
              onChange={(e) => setSimAddress(e.target.value)}
              className="px-3 py-2 rounded-lg bg-dark-700 border border-white/10 text-white text-sm"
            >
              {wallets.map((w) => (
                <option key={w.address} value={w.address}>{`${truncateAddress(w.address)} - ${w.label}`}</option>
              ))}
            </select>
            <select
              value={simType}
              onChange={(e) => setSimType(e.target.value)}
              className="px-3 py-2 rounded-lg bg-dark-700 border border-white/10 text-white text-sm"
            >
              {txTypeOptions.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <input
              value={simAmount}
              onChange={(e) => setSimAmount(e.target.value)}
              placeholder="Amount USD"
              className="px-3 py-2 rounded-lg bg-dark-700 border border-white/10 text-white text-sm"
            />
            <input
              value={simProtocol}
              onChange={(e) => setSimProtocol(e.target.value)}
              placeholder="Protocol"
              className="px-3 py-2 rounded-lg bg-dark-700 border border-white/10 text-white text-sm"
            />
            <div className="flex gap-2">
              <button
                onClick={onInjectSimulation}
                disabled={simulating || !effectiveSimAddress}
                className="flex-1 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm disabled:opacity-50"
              >
                {simulating ? "Injecting..." : "Act as Hacker"}
              </button>
              <button
                onClick={onResetSimulation}
                className="px-3 py-2 rounded-lg border border-white/10 text-gray-300 text-sm"
              >
                Reset
              </button>
            </div>
          </div>
          <p className="text-xs text-gray-500 mt-2">
            Injected events are anomaly-scored and converted into LARGE_WITHDRAWAL / FUND_MOVEMENT alerts in real time.
          </p>
        </div>
      )}

      {largeWithdrawal && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-red-200"
        >
          <div className="font-semibold text-sm">
            HIGH RISK ACTIVITY: {largeWithdrawal.label} withdrew
            {" "}{largeWithdrawal.amount_usd >= 1000000 ? `$${(largeWithdrawal.amount_usd / 1000000).toFixed(1)}M` : `$${largeWithdrawal.amount_usd.toLocaleString()}`}
            {" "}from {protocolLabel(largeWithdrawal.associated_protocol)} - {largeWithdrawal.last_activity_minutes_ago} min ago
          </div>
        </motion.div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="glass-card p-4">
          <div className="text-gray-500 text-xs">Wallets Monitored</div>
          <div className="text-2xl font-bold text-white mt-1">{stats?.wallets_monitored ?? wallets.length}</div>
        </div>
        <div className="glass-card p-4 border border-red-500/20">
          <div className="text-gray-500 text-xs">Active Threats</div>
          <div className="text-2xl font-bold text-red-400 mt-1">{stats?.active_threats ?? 0}</div>
        </div>
        <div className="glass-card p-4">
          <div className="text-gray-500 text-xs">Alerts Today</div>
          <div className="text-2xl font-bold text-orange-300 mt-1">{stats?.alerts_today ?? 0}</div>
        </div>
        <div className="glass-card p-4">
          <div className="text-gray-500 text-xs">Last Scan</div>
          <div className="text-2xl font-bold text-cyan-300 mt-1">{secondsSinceScan}s</div>
        </div>
      </div>

      <div className="space-y-3">
        <AnimatePresence>
          {wallets.map((wallet) => {
            const isPulsingThreat = wallet.activity_type === "LARGE_WITHDRAWAL";
            return (
              <motion.div
                key={`${wallet.address}-${wallet.activity_type}-${wallet.last_activity_minutes_ago}`}
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                className={`glass-card p-4 ${
                  isPulsingThreat
                    ? "border border-red-500/50 shadow-[0_0_0_1px_rgba(239,68,68,0.35)] animate-pulse"
                    : wallet.active_threat
                    ? "border border-orange-500/30"
                    : "border border-white/5"
                }`}
              >
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-2">
                      <span className="text-white font-semibold">{truncateAddress(wallet.address)}</span>
                      <button
                        onClick={() => onCopy(wallet.address)}
                        className="text-gray-400 hover:text-white transition-colors"
                        title="Copy address"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <span className={`text-xs px-2 py-0.5 rounded ${RISK_BADGES[wallet.risk_level]}`}>
                        {wallet.risk_level}
                      </span>
                      <span className="text-xs text-gray-500">{wallet.label}</span>
                    </div>

                    <div className="flex items-center gap-2 text-sm mb-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${ACTIVITY_COLORS[wallet.activity_type]}`} />
                      <span className="text-gray-200 font-medium">{wallet.status}</span>
                      <span className="text-gray-500">{wallet.activity_type.replace(/_/g, " ")}</span>
                      <span className="text-gray-500">- {wallet.last_activity_minutes_ago} min ago</span>
                    </div>

                    <p className="text-sm text-gray-300 mb-3">{wallet.description}</p>

                    <div className="flex items-center gap-2 flex-wrap mb-2">
                      {wallet.associated_protocols.map((protocol) => (
                        <span key={protocol} className="text-xs px-2 py-1 rounded bg-defi-primary/10 text-defi-primary border border-defi-primary/20">
                          {protocolLabel(protocol)}
                        </span>
                      ))}
                    </div>

                    <a
                      href={getStellarAddressUrl(wallet.address)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1 w-fit"
                    >
                      View on Stellar Explorer <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <div className="text-right min-w-[130px]">
                    <div className="text-xs text-gray-500">Signal</div>
                    <div className="text-sm text-white font-semibold mt-1">{wallet.risk_signal}</div>
                    <div className="text-xs text-gray-500 mt-2">Amount</div>
                    <div className="text-sm text-orange-300 font-semibold mt-1">
                      {wallet.amount_usd > 0 ? `$${wallet.amount_usd.toLocaleString()}` : "-"}
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {mode === "simulation" && simulationEvents.length > 0 && (
        <div className="mt-6 glass-card p-4 border border-white/10">
          <h3 className="text-sm font-semibold text-white mb-3">Recent Simulated Transactions</h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {simulationEvents.map((event) => (
              <div key={event.event_id} className="rounded-lg border border-white/10 bg-dark-700/40 px-3 py-2 text-xs text-gray-300">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white font-medium">{event.tx_type}</span>
                  <span>{new Date(event.timestamp).toLocaleTimeString()}</span>
                </div>
                <div className="mt-1">{truncateAddress(event.address)} • {protocolLabel(event.protocol)} • ${event.amount_usd.toLocaleString()} • actor={event.actor}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="w-full max-w-md rounded-xl border border-white/10 bg-dark-800 p-5"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-white">Add Wallet to Watchlist</h3>
                <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Stellar Address</label>
                  <input
                    value={addressInput}
                    onChange={(e) => setAddressInput(e.target.value)}
                    placeholder="G..."
                    className="w-full px-3 py-2 rounded-lg bg-dark-700 border border-white/10 text-white text-sm outline-none focus:border-defi-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">Label</label>
                  <input
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="Wallet label"
                    className="w-full px-3 py-2 rounded-lg bg-dark-700 border border-white/10 text-white text-sm outline-none focus:border-defi-primary"
                  />
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  onClick={() => setShowModal(false)}
                  className="px-3 py-2 rounded-lg border border-white/10 text-gray-300 text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={onAddWallet}
                  disabled={adding || !addressInput || !labelInput}
                  className="px-3 py-2 rounded-lg bg-defi-primary hover:bg-defi-primary/90 text-white text-sm disabled:opacity-50"
                >
                  {adding ? "Adding..." : "Add Wallet"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 rounded-lg border border-white/10 bg-dark-800 px-4 py-2 text-sm text-gray-200"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
