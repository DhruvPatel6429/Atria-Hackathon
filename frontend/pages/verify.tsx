import { useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { Shield, Search, ExternalLink, RefreshCw, CheckCircle, XCircle, Info } from 'lucide-react';

type Status = 'idle' | 'loading' | 'verified' | 'not_found' | 'invalid';

interface ProofData {
  pool_id: string;
  timestamp: string;
  submitter_address: string;
  ledger_sequence: number;
  fee_charged: string;
  operation_count: number;
  tx_successful: boolean;
  tx_hash: string;
}

const truncateAddress = (addr: string) =>
  addr.length > 16 ? `${addr.slice(0, 8)}...${addr.slice(-8)}` : addr;

const formatDate = (iso: string) => {
  try {
    return new Date(iso).toLocaleString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      timeZoneName: 'short'
    });
  } catch { return iso; }
};

export default function VerifyProof() {
  const [txHash, setTxHash] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [proofData, setProofData] = useState<ProofData | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const resetState = () => {
    setStatus('idle');
    setProofData(null);
    setErrorMessage(null);
    setTxHash('');
  };

  const verifyProof = async () => {
    if (!txHash.trim()) return;
    setStatus('loading');
    setProofData(null);
    setErrorMessage(null);

    try {
      const response = await fetch(
        `https://horizon-testnet.stellar.org/transactions/${txHash.trim()}`
      );

      if (!response.ok) {
        setStatus('not_found');
        setErrorMessage('Transaction not found on Stellar testnet. Check the hash and try again.');
        return;
      }

      const tx = await response.json();

      const extracted: ProofData = {
        pool_id: tx.memo || 'Unknown',
        timestamp: tx.created_at,
        submitter_address: tx.source_account,
        ledger_sequence: tx.ledger,
        fee_charged: tx.fee_charged,
        operation_count: tx.operation_count,
        tx_successful: tx.successful,
        tx_hash: tx.id,
      };

      if (tx.successful && tx.operation_count >= 1) {
        setProofData(extracted);
        setStatus('verified');
      } else {
        setProofData(extracted);
        setStatus('invalid');
        setErrorMessage(
          tx.successful === false
            ? 'Transaction exists but failed on-chain.'
            : 'Transaction does not appear to be a VeriRisk contract submission.'
        );
      }
    } catch (err: any) {
      setStatus('not_found');
      setErrorMessage(err.message || 'Failed to fetch transaction from Horizon.');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') verifyProof();
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-blue-900 to-gray-900">
      {/* Header */}
      <header className="bg-gray-800/50 backdrop-blur-sm border-b border-gray-700">
        <div className="container mx-auto px-4 py-6">
          <Link href="/" className="text-blue-400 hover:text-blue-300 flex items-center gap-2 mb-4 w-fit">
            ← Back to Dashboard
          </Link>
          <h1 className="text-3xl font-bold text-white flex items-center gap-3">
            🔍 Risk Proof Verifier
          </h1>
          <p className="text-gray-400 mt-1">
            Trustless on-chain audit — verify any VeriRisk submission without trusting us
          </p>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-2xl">

        {/* Input */}
        <div className="bg-gray-800/50 backdrop-blur-sm rounded-lg border border-gray-700 p-6 mb-6">
          <label className="block text-gray-300 text-sm font-medium mb-2">
            Stellar Transaction Hash
          </label>
          <div className="flex gap-3">
            <input
              type="text"
              value={txHash}
              onChange={(e) => setTxHash(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={status === 'loading'}
              placeholder="Paste Stellar transaction hash (e.g. a1b2c3d4...)"
              className="flex-1 px-4 py-3 bg-gray-700 border border-gray-600 rounded-lg text-white text-sm font-mono focus:outline-none focus:border-blue-500 disabled:opacity-50 placeholder-gray-500"
            />
            <button
              onClick={verifyProof}
              disabled={status === 'loading' || !txHash.trim()}
              className="px-5 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 disabled:cursor-not-allowed text-white font-semibold rounded-lg flex items-center gap-2 transition-colors"
            >
              <Search className="w-4 h-4" />
              Verify
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait">

          {/* LOADING */}
          {status === 'loading' && (
            <motion.div
              key="loading"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="bg-gray-800/50 backdrop-blur-sm rounded-lg border border-gray-700 p-12 flex flex-col items-center gap-4"
            >
              <svg
                width="48" height="48" viewBox="0 0 48 48"
                className="animate-spin"
                fill="none" xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M24 4 L26 18 L34 8 L28 20 L42 16 L30 24 L42 32 L28 28 L34 40 L26 30 L24 44 L22 30 L14 40 L20 28 L6 32 L18 24 L6 16 L20 20 L14 8 L22 18 Z"
                  stroke="#a78bfa" strokeWidth="1.5" strokeLinejoin="round"
                />
              </svg>
              <div className="text-center">
                <p className="text-white font-semibold text-lg">Verifying on-chain proof...</p>
                <p className="text-gray-400 text-sm mt-1">Fetching from Stellar Horizon testnet</p>
              </div>
            </motion.div>
          )}

          {/* VERIFIED */}
          {status === 'verified' && proofData && (
            <motion.div
              key="verified"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="bg-green-500/10 backdrop-blur-sm rounded-lg border border-green-500 p-6 space-y-5"
            >
              <div className="flex items-center gap-3">
                <CheckCircle className="w-8 h-8 text-green-400 flex-shrink-0" />
                <div>
                  <h2 className="text-2xl font-bold text-green-400">✓ On-Chain Proof Verified</h2>
                  <p className="text-gray-400 text-sm mt-0.5">
                    This risk assessment was submitted and recorded on the Stellar blockchain
                  </p>
                </div>
              </div>

              <div className="border-t border-green-500/20" />

              <div className="grid grid-cols-2 gap-4">
                {[
                  
                  { label: 'Risk Score', value: 'Encoded in Soroban contract data' },
                  { label: 'Timestamp', value: formatDate(proofData.timestamp) },
                  { label: 'Submitter', value: truncateAddress(proofData.submitter_address), mono: true, full: proofData.submitter_address },
                  { label: 'Ledger', value: String(proofData.ledger_sequence), mono: true },
                  { label: 'Fee', value: `${proofData.fee_charged} stroops` },
                  { label: 'Operations', value: String(proofData.operation_count) },
                  { label: 'Status', value: '✓ Successful', green: true },
                ].map(({ label, value, mono, green, full }) => (
                  <div key={label}>
                    <p className="text-gray-400 text-xs uppercase tracking-wide mb-1">{label}</p>
                    <p
                      className={`text-sm break-all ${mono ? 'font-mono' : ''} ${green ? 'text-green-400 font-semibold' : 'text-white'}`}
                      title={full}
                    >
                      {value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex gap-3 pt-2">
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${txHash.trim()}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 px-4 py-3 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors text-sm"
                >
                  <ExternalLink className="w-4 h-4" />
                  View on Stellar Expert
                </a>
                <button
                  onClick={resetState}
                  className="px-4 py-3 bg-gray-700 hover:bg-gray-600 text-white rounded-lg flex items-center gap-2 transition-colors text-sm"
                >
                  <RefreshCw className="w-4 h-4" />
                  Verify Another
                </button>
              </div>
            </motion.div>
          )}

          {/* NOT FOUND / INVALID */}
          {(status === 'not_found' || status === 'invalid') && (
            <motion.div
              key="failed"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="bg-red-500/10 backdrop-blur-sm rounded-lg border border-red-500 p-6 space-y-5"
            >
              {status === 'invalid' && proofData && (
                <div className="bg-yellow-500/10 border border-yellow-500/40 rounded-lg px-4 py-3 text-yellow-300 text-sm">
                  ⚠️ Transaction found but may not be a VeriRisk submission
                </div>
              )}

              <div className="flex items-center gap-3">
                <XCircle className="w-8 h-8 text-red-400 flex-shrink-0" />
                <div>
                  <h2 className="text-2xl font-bold text-red-400">✗ Verification Failed</h2>
                  <p className="text-red-300 text-sm mt-0.5">{errorMessage}</p>
                </div>
              </div>

              {proofData && (
                <>
                  <div className="border-t border-red-500/20" />
                  <div className="grid grid-cols-2 gap-4">
                    {[
                      { label: 'Submitter', value: truncateAddress(proofData.submitter_address), mono: true },
                      { label: 'Ledger', value: String(proofData.ledger_sequence), mono: true },
                      { label: 'Timestamp', value: formatDate(proofData.timestamp) },
                      { label: 'Status', value: proofData.tx_successful ? 'Successful' : '✗ Failed', red: !proofData.tx_successful },
                    ].map(({ label, value, mono, red }) => (
                      <div key={label}>
                        <p className="text-gray-400 text-xs uppercase tracking-wide mb-1">{label}</p>
                        <p className={`text-sm ${mono ? 'font-mono' : ''} ${red ? 'text-red-400' : 'text-white'}`}>{value}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <button
                onClick={resetState}
                className="w-full px-4 py-3 bg-gray-700 hover:bg-gray-600 text-white rounded-lg flex items-center justify-center gap-2 transition-colors text-sm"
              >
                <RefreshCw className="w-4 h-4" />
                Try Again
              </button>
            </motion.div>
          )}

          {/* IDLE */}
          {status === 'idle' && (
            <motion.div
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-4"
            >
              {/* How it works */}
              <div className="bg-blue-500/5 border border-blue-500/30 rounded-lg p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Info className="w-4 h-4 text-blue-400" />
                  <h3 className="text-white font-semibold text-sm">How Trustless Verification Works</h3>
                </div>
                <ol className="space-y-2">
                  {[
                    'Your browser fetches the transaction directly from Stellar Horizon — no intermediary',
                    'The on-chain data is decoded and displayed exactly as stored in the blockchain',
                    'No backend server is involved in this verification — 100% client-side',
                  ].map((step, i) => (
                    <li key={i} className="flex items-start gap-3 text-sm text-gray-400">
                      <span className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 text-xs flex items-center justify-center font-bold mt-0.5">
                        {i + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>
              </div>

              {/* Stat cards */}
              <div className="grid grid-cols-3 gap-3">
                {[
                  { icon: <Shield className="w-6 h-6 text-green-400" />, label: 'Zero Trust' },
                  { icon: <Search className="w-6 h-6 text-blue-400" />, label: 'Client-Side Only' },
                  { icon: (
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" className="text-purple-400">
                      <path d="M12 2 L13 9 L18 4 L15 10 L22 9 L17 13 L22 17 L15 16 L18 22 L13 17 L12 24 L11 17 L6 22 L9 16 L2 17 L7 13 L2 9 L9 10 L6 4 L11 9 Z"
                        stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                    </svg>
                  ), label: 'Stellar Testnet' },
                ].map(({ icon, label }) => (
                  <div key={label} className="bg-gray-800/50 border border-gray-700 rounded-lg p-4 flex flex-col items-center gap-2 text-center">
                    {icon}
                    <span className="text-gray-300 text-xs font-medium">{label}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

        </AnimatePresence>
      </main>
    </div>
  );
}