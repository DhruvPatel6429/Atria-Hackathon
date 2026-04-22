import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';

interface Ledger {
  id: string;
  paging_token: string;
  sequence: number;
  transaction_count: number;
  operation_count: number;
  closed_at: string;
  total_coins: string;
  fee_pool: string;
  base_fee_in_stroops: number;
  base_reserve: string;
  max_tx_set_size: number;
  protocol_version: string;
}

interface HeartbeatPoint {
  id: string;
  time: number;
  hasTransactions: boolean;
}

const StellarLedgerHeartbeat: React.FC = () => {
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeAgo, setTimeAgo] = useState<string>('');
  const [heartbeatPoints, setHeartbeatPoints] = useState<HeartbeatPoint[]>([]);
  const [demoMode, setDemoMode] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Use ref instead of state for lastLedgerSeq to avoid closure trap
  const lastLedgerSeqRef = useRef<number>(0);
  const isFirstLoadRef = useRef<boolean>(true);

  // Generate mock ledger data for demo
  const generateMockLedgers = (): Ledger[] => {
    const now = new Date();
    return Array.from({ length: 10 }, (_, i) => {
      const sequence = 62241271 - i;
      const hasTransaction = Math.random() > 0.4; // 60% chance of transaction
      return {
        id: `mock-${sequence}`,
        paging_token: `${sequence}-0`,
        sequence,
        transaction_count: hasTransaction ? Math.floor(Math.random() * 8) + 1 : 0,
        operation_count: hasTransaction ? Math.floor(Math.random() * 20) + 5 : 0,
        closed_at: new Date(now.getTime() - i * 5000).toISOString(),
        total_coins: '50000000000.0000000',
        fee_pool: '100000.0000000',
        base_fee_in_stroops: 100,
        base_reserve: '0.5000000',
        max_tx_set_size: 1000,
        protocol_version: '20'
      };
    });
  };

  const fetchLedgers = async () => {
    try {
      let records: Ledger[];
      
      if (demoMode) {
        // Use mock data
        records = generateMockLedgers();
      } else {
        // Fetch from Stellar mainnet
        const response = await fetch(
          'https://horizon.stellar.org/ledgers?order=desc&limit=50'
        );
        const data = await response.json();

        if (data._embedded && data._embedded.records) {
          const allRecords: Ledger[] = data._embedded.records;
          // Only show first 10 in UI
          records = allRecords.slice(0, 10);
        } else {
          throw new Error('Invalid API response');
        }
      }

      const currentLatestSeq = records[0].sequence;

        if (isFirstLoadRef.current) {
          // First load — populate with all 10 ledgers
          const initialPoints = [...records].reverse().map((ledger, idx) => ({
            id: ledger.id,
            time: Date.now() - (idx * 500),
            hasTransactions: ledger.transaction_count > 0
          }));
          setHeartbeatPoints(initialPoints);
          lastLedgerSeqRef.current = currentLatestSeq;
          isFirstLoadRef.current = false;
        } else if (currentLatestSeq > lastLedgerSeqRef.current) {
          // New ledger arrived
          lastLedgerSeqRef.current = currentLatestSeq;
          setHeartbeatPoints(prev => [
            ...prev,
            {
              id: records[0].id,
              time: Date.now(),
              hasTransactions: records[0].transaction_count > 0
            }
          ].slice(-20));
        }

        // Debug log
        console.log('Ledger data fetched:', {
          mode: demoMode ? 'DEMO' : 'LIVE MAINNET',
          count: records.length,
          transactions: records.map(r => r.transaction_count),
          baseFees: records.map(r => r.base_fee_in_stroops),
          sample: records[0]
        });
        
        setLedgers(records);
        setError(null);
    } catch (err) {
      setError('Failed to fetch ledger data');
      console.error('Fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  // Time ago updater
  useEffect(() => {
    if (ledgers.length === 0) return;
    const updateTimeAgo = () => {
      const latestClosedAt = new Date(ledgers[0].closed_at).getTime();
      const secondsAgo = Math.floor((Date.now() - latestClosedAt) / 1000);
      setTimeAgo(`${secondsAgo} seconds ago`);
    };
    updateTimeAgo();
    const interval = setInterval(updateTimeAgo, 1000);
    return () => clearInterval(interval);
  }, [ledgers]);

  // Poll for updates and add new heartbeat points
  useEffect(() => {
    fetchLedgers();
    const pollInterval = setInterval(fetchLedgers, 5000);
    return () => clearInterval(pollInterval);
  }, [demoMode]);

  // Continuous heartbeat animation - add subtle baseline points
  useEffect(() => {
    if (demoMode) {
      // In demo mode, add more frequent heartbeat updates
      const demoInterval = setInterval(() => {
        setHeartbeatPoints(prev => [
          ...prev,
          {
            id: `demo-${Date.now()}`,
            time: Date.now(),
            hasTransactions: Math.random() > 0.5
          }
        ].slice(-25));
      }, 800);
      return () => clearInterval(demoInterval);
    }
  }, [demoMode]);

  // Auto-scroll ticker
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const scroll = () => {
      if (container.scrollLeft < container.scrollWidth - container.clientWidth) {
        container.scrollLeft += 2;
      } else {
        container.scrollLeft = 0;
      }
    };
    const scrollInterval = setInterval(scroll, 15);
    return () => clearInterval(scrollInterval);
  }, []);

  const generateHeartbeatPath = () => {
    const width = 400;
    const height = 100;
    const centerY = height / 2;
    let pathData = `M 0,${centerY}`;

    heartbeatPoints.forEach((point, index) => {
      const x = (index / Math.max(heartbeatPoints.length - 1, 1)) * width;
      pathData += ` L ${x},${centerY}`;
      // Bigger spikes for transactions, smaller for empty ledgers
      const spikeHeight = point.hasTransactions ? 35 : 12;
      pathData += ` L ${x + 5},${centerY - spikeHeight} L ${x + 10},${centerY + 18} L ${x + 15},${centerY}`;
    });

    pathData += ` L ${width},${centerY}`;
    return pathData;
  };

  return (
    <div className="w-full bg-gradient-to-br from-slate-900 to-slate-800 rounded-lg p-6 space-y-6 shadow-2xl">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-white mb-1 flex items-center gap-2">
            <motion.div
              animate={{ scale: [1, 1.2, 1] }}
              transition={{ duration: 0.6, repeat: Infinity }}
              className="w-3 h-3 bg-red-500 rounded-full"
            />
            Stellar Ledger Heartbeat
          </h1>
          <p className="text-slate-400 text-sm">Mainnet Live Stream</p>
        </div>
        <div className="text-right">
          <p className="text-slate-300 text-sm">Latest Close Time</p>
          <p className="text-xl font-mono text-emerald-400 font-semibold">
            {timeAgo || 'Loading...'}
          </p>
        </div>
      </div>

      {/* Demo Mode Toggle */}
      <div className="flex items-center gap-3 mt-4 p-4 bg-slate-800 rounded-lg border border-slate-700">
        <label className="flex items-center gap-2 cursor-pointer group flex-1">
          <input
            type="checkbox"
            checked={demoMode}
            onChange={(e) => {
              setDemoMode(e.target.checked);
              isFirstLoadRef.current = true;
            }}
            className="w-5 h-5 rounded border-slate-400 text-purple-500 focus:ring-purple-500 cursor-pointer"
          />
          <span className="text-sm font-medium text-slate-200">
            {demoMode ? '📺 Demo Mode (With Transactions)' : '🌐 Live Mode (Mainnet)'}
          </span>
        </label>
        <div className="text-xs text-slate-400 italic text-right">
          {demoMode ? '✨ Mock data showing transaction highlights' : '🔴 Real-time Stellar mainnet'}
        </div>
      </div>

      {/* EKG */}
      <div className="bg-slate-800 rounded-lg p-4 overflow-hidden border border-slate-700">
        <svg
          width="100%"
          height="120"
          viewBox="0 0 400 100"
          preserveAspectRatio="none"
          className="w-full"
        >
          <defs>
            <pattern id="grid" width="40" height="10" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 10" fill="none" stroke="rgba(148,163,184,0.1)" strokeWidth="0.5" />
            </pattern>
            <filter id="glow">
              <feGaussianBlur stdDeviation="2" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <rect width="400" height="100" fill="url(#grid)" />
          <line x1="0" y1="50" x2="400" y2="50" stroke="rgba(15,23,42,0.5)" strokeWidth="1" strokeDasharray="5,5" />
          {heartbeatPoints.length > 0 ? (
            <>
              <motion.path
                key={`heartbeat-${heartbeatPoints.length}`}
                d={generateHeartbeatPath()}
                stroke="#10b981"
                strokeWidth="2.5"
                fill="none"
                filter="url(#glow)"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ 
                  pathLength: 1, 
                  opacity: 1,
                  transition: {
                    pathLength: { duration: 2, ease: 'linear' },
                    opacity: { duration: 0.5 }
                  }
                }}
              />
              <motion.path
                key={`glow-${heartbeatPoints.length}`}
                d={generateHeartbeatPath()}
                stroke="#10b981"
                strokeWidth="6"
                fill="none"
                opacity="0.2"
                initial={{ pathLength: 0 }}
                animate={{ 
                  pathLength: 1,
                  transition: { duration: 2.5, ease: 'linear' }
                }}
              />
            </>
          ) : (
            <line x1="0" y1="50" x2="400" y2="50" stroke="#10b981" strokeWidth="2" />
          )}
        </svg>
      </div>

      {/* Ticker */}
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wide">
          Ledger Sequences
        </h2>
        <div
          ref={scrollContainerRef}
          className="flex gap-3 overflow-x-auto pb-2"
          style={{ scrollBehavior: 'smooth' }}
        >
          {loading && ledgers.length === 0 ? (
            <div className="text-slate-400">Loading ledgers...</div>
          ) : error ? (
            <div className="text-red-400">{error}</div>
          ) : (
            ledgers.map((ledger, index) => (
              <motion.div
                key={ledger.id}
                initial={{ opacity: 0, scale: 0.8, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ delay: index * 0.05, type: 'spring', stiffness: 200 }}
                className="flex-shrink-0 relative"
              >
                {ledger.transaction_count > 0 && (
                  <motion.div
                    animate={{ boxShadow: ['0 0 0 0 rgba(168,85,247,0.4)', '0 0 0 15px rgba(168,85,247,0)'] }}
                    transition={{ duration: 1.5, repeat: Infinity }}
                    className="absolute inset-0 rounded-lg"
                  />
                )}
                <motion.div
                  animate={{
                    boxShadow: ledger.transaction_count > 0
                      ? ['0 0 20px rgba(168,85,247,0.5)', '0 0 30px rgba(168,85,247,0.8)']
                      : ['0 0 10px rgba(51,65,85,0.3)', '0 0 15px rgba(71,85,105,0.5)'],
                    scale: ledger.transaction_count > 0 ? [1, 1.05, 1] : 1
                  }}
                  transition={{ duration: ledger.transaction_count > 0 ? 1.2 : 2, repeat: Infinity, repeatType: 'reverse' }}
                  className={`px-4 py-3 rounded-lg font-mono font-bold text-sm border cursor-pointer transition-all duration-300
                    ${ledger.transaction_count > 0
                      ? 'bg-gradient-to-br from-purple-900 to-purple-800 text-purple-100 border-purple-500'
                      : 'bg-slate-700 text-slate-200 border-slate-600 hover:bg-slate-600 hover:border-slate-500'
                    }`}
                >
                  <div className="flex flex-col items-center gap-1">
                    <span className="text-xs text-slate-400 font-normal">#{ledger.sequence}</span>
                    {ledger.transaction_count > 0 && (
                      <motion.span
                        animate={{ opacity: [0.5, 1, 0.5] }}
                        transition={{ duration: 0.8, repeat: Infinity }}
                        className="text-xs text-purple-300 font-semibold"
                      >
                        {ledger.transaction_count} TX
                      </motion.span>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            ))
          )}
        </div>
      </div>

      {/* Stats */}
      {ledgers.length > 0 && (
        <div className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-700">
          <div>
            <p className="text-xs text-slate-400 uppercase">Total Transactions</p>
            <p className="text-lg font-bold text-emerald-400">
              {ledgers.reduce((sum, l) => sum + (l.transaction_count || 0), 0)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase">Active Ledgers</p>
            <p className="text-lg font-bold text-blue-400">
              {ledgers.filter(l => (l.transaction_count || 0) > 0).length}/{ledgers.length}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase">Latest Base Fee</p>
            <p className="text-lg font-bold text-slate-300">
              {ledgers[0]?.base_fee_in_stroops ? `${ledgers[0].base_fee_in_stroops} stroops` : 'N/A'}
            </p>
          </div>
        </div>
      )}

      {/* Debug info - shows actual API data */}
      {ledgers.length > 0 && (
        <div className="mt-4 p-3 bg-slate-900 rounded-lg border border-slate-600 text-[11px] font-mono text-slate-400 max-h-20 overflow-y-auto">
          <div className="font-bold text-slate-300 mb-1">📊 API Data:</div>
          <div>TX counts: [{ledgers.map(l => l.transaction_count || 0).join(', ')}]</div>
          <div>Base fees: [{ledgers.map(l => l.base_fee_in_stroops || '?').join(', ')}]</div>
          <div className="mt-1 text-slate-500">Ledgers: {ledgers[0]?.sequence} → {ledgers[ledgers.length - 1]?.sequence}</div>
        </div>
      )}
    </div>
  );
};

export default StellarLedgerHeartbeat;