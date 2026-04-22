import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';

interface DefenseLogItem {
  id: number;
  pool_id: string;
  risk_score: number;
  actions: string[];
  tx_hashes: string[];
  triggered_at: string;
  success: boolean;
  error_message?: string | null;
}

interface DefenseStatus {
  enabled: boolean;
  check_interval_minutes: number;
  last_cycle: string | null;
  total_actions_triggered: number;
  recent_actions: DefenseLogItem[];
}

interface AutoDefensePanelProps {
  poolId?: string;
}

const STELLAR_NETWORK = process.env.NEXT_PUBLIC_STELLAR_NETWORK || 'testnet';

function getStellarTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/${STELLAR_NETWORK}/tx/${txHash}`;
}

function relativeTime(value?: string | null): string {
  if (!value) return 'never';
  const now = new Date().getTime();
  const ts = new Date(value).getTime();
  const diffMs = Math.max(0, now - ts);
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function truncateMiddle(value: string, front = 8, back = 6): string {
  if (!value) return '-';
  if (back <= 0) return value.length > front ? `${value.slice(0, front)}...` : value;
  if (value.length <= front + back + 3) return value;
  return `${value.slice(0, front)}...${value.slice(-back)}`;
}

export default function AutoDefensePanel({ poolId }: AutoDefensePanelProps) {
  const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || 'http://localhost:8001';
  const [status, setStatus] = useState<DefenseStatus | null>(null);
  const [logRows, setLogRows] = useState<DefenseLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [triggering, setTriggering] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const statusReq = axios.get(`${API_URL}/api/defense/status`);
      const logUrl = poolId
        ? `${API_URL}/api/defense/log?pool_id=${encodeURIComponent(poolId)}&limit=10`
        : `${API_URL}/api/defense/log?limit=10`;
      const logReq = axios.get(logUrl);

      const [statusRes, logRes] = await Promise.all([statusReq, logReq]);
      setStatus(statusRes.data);
      setLogRows(logRes.data || []);
    } catch (error) {
      console.error('Failed to fetch auto defense data', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [poolId]);

  const isActive = useMemo(() => {
    if (!status?.last_cycle) return false;
    const diff = Date.now() - new Date(status.last_cycle).getTime();
    return diff <= 10 * 60 * 1000;
  }, [status?.last_cycle]);

  const latestSuccess = useMemo(
    () => (status?.recent_actions || []).find((entry) => entry.success),
    [status?.recent_actions]
  );

  const handleManualTrigger = async () => {
    if (!poolId) return;
    setTriggering(true);
    try {
      const response = await axios.post(
        `${API_URL}/api/defense/trigger/${encodeURIComponent(poolId)}`
      );
      if (response.data?.triggered) {
        alert('Defense triggered successfully');
      } else {
        alert('No action needed — risk below threshold');
      }
      await fetchData();
    } catch (error: any) {
      alert(error?.response?.data?.detail || 'Failed to trigger defense check');
    } finally {
      setTriggering(false);
    }
  };

  return (
    <div className="glass-card p-6 space-y-6">
      {/* ── Header Row ── */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="text-white font-semibold">Auto-Defense Engine</div>
        <div className="flex items-center gap-2 text-sm text-gray-300">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              isActive ? 'bg-green-400 animate-pulse' : 'bg-gray-500'
            }`}
          />
          <span>{isActive ? 'Active' : 'Idle'}</span>
        </div>
        <div className="inline-flex items-center rounded-full bg-purple-100 px-3 py-1 text-xs font-semibold text-purple-800">
          {status?.total_actions_triggered || 0} total actions
        </div>
      </div>

      {/* ── Latest Success Timeline ── */}
      {latestSuccess && (
        <div className="space-y-4">
          {/* Step 1 */}
          <div className="flex gap-3">
            <div className="relative flex-shrink-0">
              <span className="mt-1 block h-3 w-3 rounded-full bg-red-500" />
              <span className="absolute left-1.5 top-4 h-12 border-l-2 border-gray-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-white">⚠ Risk threshold crossed</p>
              <p className="text-xs text-gray-400">
                Score:{' '}
                {latestSuccess.risk_score?.toFixed?.(1) ?? latestSuccess.risk_score}
              </p>
            </div>
          </div>

          {/* Step 2 */}
          <div className="flex gap-3">
            <div className="relative flex-shrink-0">
              <span className="mt-1 block h-3 w-3 rounded-full bg-amber-500" />
              <span className="absolute left-1.5 top-4 h-12 border-l-2 border-gray-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-white">⚙ Defense actions executed</p>
              <p className="text-xs text-gray-400">
                {(latestSuccess.actions || []).join(', ') || '-'}
              </p>
            </div>
          </div>

          {/* Step 3 */}
          <div className="flex gap-3">
            <div className="flex-shrink-0">
              <span className="mt-1 block h-3 w-3 rounded-full bg-green-500" />
            </div>
            <div>
              <p className="text-sm font-medium text-white">🌟 Stellar transaction confirmed</p>
              {latestSuccess.tx_hashes?.[0] ? (
                <a
                  href={getStellarTxUrl(latestSuccess.tx_hashes[0])}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-purple-400 hover:text-purple-300 hover:underline break-all"
                >
                  {latestSuccess.tx_hashes[0]}
                </a>
              ) : (
                <p className="text-xs text-gray-400">No transaction hash</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Defense Log Table ── */}
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left text-gray-400">
              <th className="pb-2">Time</th>
              <th className="pb-2">Pool</th>
              <th className="pb-2">Risk</th>
              <th className="pb-2">Actions</th>
              <th className="pb-2">Tx</th>
              <th className="pb-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {logRows.map((row) => (
              <tr key={row.id} className="border-t border-white/10 text-gray-200">
                <td className="py-2 pr-3 text-xs text-gray-400">
                  {relativeTime(row.triggered_at)}
                </td>
                <td className="py-2 pr-3" title={row.pool_id}>
                  {truncateMiddle(row.pool_id, 20, 0)}
                </td>
                <td
                  className={`py-2 pr-3 font-semibold ${
                    row.risk_score > 75
                      ? 'text-red-400'
                      : row.risk_score > 60
                      ? 'text-amber-400'
                      : 'text-green-400'
                  }`}
                >
                  {row.risk_score?.toFixed?.(1) ?? row.risk_score}
                </td>
                <td className="py-2 pr-3">
                  <div className="flex flex-wrap gap-1">
                    {(row.actions || []).map((action) => (
                      <span
                        key={`${row.id}-${action}`}
                        className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]"
                      >
                        {action}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="py-2 pr-3">
                  {row.tx_hashes?.[0] ? (
                    <a
                      href={getStellarTxUrl(row.tx_hashes[0])}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-purple-400 hover:text-purple-300 hover:underline"
                    >
                      {truncateMiddle(row.tx_hashes[0], 8, 0)}
                    </a>
                  ) : (
                    <span className="text-gray-500">-</span>
                  )}
                </td>
                <td className="py-2 pr-3">
                  {row.success ? (
                    <span className="text-green-400">✓</span>
                  ) : (
                    <span className="text-red-400">
                      ✗ {row.error_message || 'failed'}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {!loading && logRows.length === 0 && (
          <p className="py-6 text-center text-sm text-gray-500">
            No defense actions triggered yet.
          </p>
        )}
      </div>

      {/* ── Manual Trigger Button ── */}
      {poolId && (
        <div className="pt-2">
          <button
            onClick={handleManualTrigger}
            disabled={triggering}
            className="rounded-lg bg-defi-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-defi-secondary disabled:opacity-60"
          >
            {triggering ? 'Triggering...' : 'Trigger Defense Check Now'}
          </button>
        </div>
      )}
    </div>
  );
}