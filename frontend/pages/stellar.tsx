import StellarLedgerHeartbeat from '../components/StellarLedgerHeartbeat';
import Link from 'next/link';

export default function StellarPage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-blue-900 to-gray-900">
      <header className="bg-gray-800/50 backdrop-blur-sm border-b border-gray-700">
        <div className="container mx-auto px-4 py-6">
          <Link href="/" className="text-blue-400 hover:text-blue-300 flex items-center gap-2 mb-4">
            ← Back to Dashboard
          </Link>
          <h1 className="text-3xl font-bold text-white flex items-center gap-3">
            🌟 Stellar Network Heartbeat
          </h1>
          <p className="text-gray-400 mt-1">Live Stellar testnet ledger feed — updates every 5 seconds</p>
        </div>
      </header>
      <main className="container mx-auto px-4 py-8">
        <StellarLedgerHeartbeat />
      </main>
    </div>
  );
}
