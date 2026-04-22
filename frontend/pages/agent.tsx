import { useEffect, useRef, useState } from 'react';
import axios from 'axios';

type AgentEvent = {
  type: string;
  content?: string;
  tool?: string;
  input?: Record<string, unknown>;
  result_preview?: string;
  summary?: any;
  message?: string;
};

type AgentHistoryItem = {
  session_id: string;
  started_at: string;
  completed_at: string | null;
  status: 'completed' | 'running' | 'failed' | string;
  final_summary: string | null;
  iterations: number;
  total_tokens_used: number;
  actions_taken: Array<{
    pool_id?: string;
    reason?: string;
    tx_hash?: string;
    explorer_url?: string;
    success?: boolean;
  }>;
  pools_investigated: string[];
};

export default function AgentPage() {
  const API_URL = process.env.NEXT_PUBLIC_BACKEND_API || 'http://localhost:8001';

  const [messages, setMessages] = useState<AgentEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<AgentHistoryItem[]>([]);
  const [selectedSession, setSelectedSession] = useState<AgentHistoryItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const sourceRef = useRef<EventSource | null>(null);

  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await axios.get(`${API_URL}/api/agent/history?limit=10`);
      setHistory(res.data || []);
    } catch (error) {
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  const openHistoryDetail = async (sessionId: string) => {
    try {
      const res = await axios.get(`${API_URL}/api/agent/history/${encodeURIComponent(sessionId)}`);
      setSelectedSession(res.data);
      setModalOpen(true);
    } catch (error) {
      console.error('Failed to fetch session detail', error);
    }
  };

  const handleRunAgent = async () => {
    if (running) return;

    setRunning(true);
    setMessages([]);

    try {
      const runRes = await axios.post(`${API_URL}/api/agent/run`);
      const sessionId = runRes.data?.session_id;
      if (!sessionId) {
        setRunning(false);
        return;
      }

      const source = new EventSource(`${API_URL}/api/agent/stream/${sessionId}`);
      sourceRef.current = source;

      source.onmessage = (e) => {
        try {
          const event = JSON.parse(e.data);

          if (event.type === 'done') {
            source.close();
            sourceRef.current = null;
            setRunning(false);
            fetchHistory();
            return;
          }

          if (event.type === 'error' && event.message) {
            setMessages((prev) => [...prev, { type: 'error', content: event.message }]);
            return;
          }

          setMessages((prev) => [...prev, event]);
        } catch {
          setMessages((prev) => [...prev, { type: 'error', content: 'Invalid stream payload' }]);
        }
      };

      source.onerror = () => {
        source.close();
        sourceRef.current = null;
        setRunning(false);
      };
    } catch (error: any) {
      const detail = error?.response?.data?.detail || 'Failed to start agent cycle';
      setMessages([{ type: 'error', content: detail }]);
      setRunning(false);
    }
  };

  useEffect(() => {
    fetchHistory();

    const interval = setInterval(() => {
      fetchHistory();
    }, 60000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    return () => {
      if (sourceRef.current) {
        sourceRef.current.close();
      }
    };
  }, []);

  const latest = history[0] || null;
  const latestActions = latest?.actions_taken || [];

  return (
    <div className="container mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white">AI Risk Guardian</h1>
          <p className="text-gray-400 mt-1">Autonomous monitoring agent powered by Gemini</p>
        </div>
        <button
          onClick={handleRunAgent}
          disabled={running}
          className="rounded-lg bg-defi-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-defi-secondary disabled:opacity-60"
        >
          {running ? 'Running...' : 'Run Agent Now'}
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-11 gap-6">
        <div className="xl:col-span-6 space-y-4">
          <div className="bg-gray-950 rounded-xl p-4 font-mono text-sm overflow-y-auto h-[520px] border border-gray-800">
            <div className="space-y-3">
              {messages.map((msg, idx) => {
                if (msg.type === 'cycle_start') {
                  return (
                    <p key={idx} className="text-gray-500">── Agent cycle started ──</p>
                  );
                }

                if (msg.type === 'thought') {
                  return (
                    <div key={idx}>
                      <span className="text-blue-400 font-bold">🧠 Guardian: </span>
                      <span className="text-gray-200 whitespace-pre-wrap break-words">{msg.content}</span>
                    </div>
                  );
                }

                if (msg.type === 'tool_call') {
                  return (
                    <div key={idx}>
                      <span className="text-cyan-400">⚙ Calling: {msg.tool}</span>
                      <pre className="text-gray-500 text-xs mt-1 ml-4 whitespace-pre-wrap break-words">
                        {JSON.stringify(msg.input || {}, null, 2).split('\n').slice(0, 4).join('\n')}
                      </pre>
                    </div>
                  );
                }

                if (msg.type === 'tool_result') {
                  return (
                    <div key={idx}>
                      <span className="text-gray-500 text-xs">📊 {msg.tool}: {msg.result_preview}</span>
                    </div>
                  );
                }

                if (msg.type === 'cycle_complete') {
                  return (
                    <p key={idx} className="text-green-400 font-bold">── Cycle complete ──</p>
                  );
                }

                if (msg.type === 'error') {
                  return (
                    <p key={idx} className="text-red-400">Error: {msg.content}</p>
                  );
                }

                return null;
              })}
              <div ref={bottomRef} />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm">
              <span className={`h-2.5 w-2.5 rounded-full ${running ? 'bg-green-400 animate-pulse' : 'bg-gray-500'}`} />
              <span className="text-gray-300">{running ? 'Agent running...' : 'Idle'}</span>
            </div>
            <button
              onClick={handleRunAgent}
              disabled={running}
              className="rounded-lg bg-defi-primary px-4 py-2 text-sm font-semibold text-white hover:bg-defi-secondary disabled:opacity-60"
            >
              {running ? 'Running...' : 'Run Agent Now'}
            </button>
          </div>
        </div>

        <div className="xl:col-span-5 space-y-4">
          <div className="rounded-xl bg-white p-5 border border-gray-200">
            <h2 className="text-lg font-semibold text-gray-900 mb-3">Last Cycle Summary</h2>
            {!latest && (
              <p className="text-gray-400 text-center py-6">No cycles run yet</p>
            )}
            {latest && (
              <>
                <p className="text-gray-700 leading-relaxed">
                  {latest.final_summary || 'Cycle completed with no summary text.'}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <span className="bg-gray-100 rounded-full px-3 py-1 text-sm text-gray-700">
                    {latest.pools_investigated.length} protocols investigated
                  </span>
                  <span className="bg-gray-100 rounded-full px-3 py-1 text-sm text-gray-700">
                    {latest.actions_taken.length} actions taken
                  </span>
                  <span className="bg-gray-100 rounded-full px-3 py-1 text-sm text-gray-700">
                    {latest.iterations} iterations
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-3">
                  Ran at {new Date(latest.started_at).toLocaleString()}
                </p>
              </>
            )}
          </div>

          <div className="rounded-xl bg-white p-5 border border-gray-200">
            <h2 className="text-lg font-semibold text-gray-900 mb-3">Defense Actions (last cycle)</h2>
            {latestActions.length === 0 && (
              <p className="text-gray-400 text-sm">No defensive actions required in last cycle</p>
            )}
            <div className="space-y-3">
              {latestActions.map((action, idx) => (
                <div key={`${action.pool_id || 'pool'}-${idx}`} className="rounded-lg border border-gray-200 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-gray-900">{action.pool_id || 'Unknown pool'}</p>
                      <p className="text-gray-500 italic text-sm mt-1">{action.reason || 'No reason provided'}</p>
                      {action.tx_hash && (
                        <a
                          href={action.explorer_url || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-500 text-xs underline mt-1 inline-block"
                        >
                          {action.tx_hash.slice(0, 10)}...
                        </a>
                      )}
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        action.success
                          ? 'bg-green-100 text-green-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {action.success ? '✓ Confirmed' : '✗ Failed'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-white p-5 border border-gray-200">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-gray-900">Cycle History</h2>
              {loadingHistory && <span className="text-xs text-gray-500">Refreshing...</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-200">
                    <th className="pb-2 pr-3">Started</th>
                    <th className="pb-2 pr-3">Status</th>
                    <th className="pb-2 pr-3">Protocols</th>
                    <th className="pb-2 pr-3">Actions</th>
                    <th className="pb-2 pr-3">Iters</th>
                    <th className="pb-2"> </th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((row) => (
                    <tr key={row.session_id} className="border-b border-gray-100 text-gray-700">
                      <td className="py-2 pr-3">{new Date(row.started_at).toLocaleString()}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            row.status === 'completed'
                              ? 'bg-green-100 text-green-800'
                              : row.status === 'running'
                              ? 'bg-amber-100 text-amber-800 animate-pulse'
                              : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-2 pr-3">{row.pools_investigated.length}</td>
                      <td className="py-2 pr-3">{row.actions_taken.length}</td>
                      <td className="py-2 pr-3">{row.iterations}</td>
                      <td className="py-2">
                        <button
                          onClick={() => openHistoryDetail(row.session_id)}
                          className="text-xs rounded-md border border-gray-300 px-2 py-1 hover:bg-gray-50"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {modalOpen && selectedSession && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white w-full max-w-lg rounded-xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-semibold text-gray-900">Cycle Summary</h3>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-md border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50"
              >
                Close
              </button>
            </div>
            <p className="text-gray-700 whitespace-pre-wrap">
              {selectedSession.final_summary || 'No summary available for this cycle.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
