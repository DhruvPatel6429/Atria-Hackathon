import { motion } from 'framer-motion';
import Link from 'next/link';
import { Shield, TrendingUp, AlertTriangle, CheckCircle, XCircle, Clock, Zap } from 'lucide-react';

export default function Comparison() {
  return (
    <div className="min-h-screen bg-dark-900">
      {/* Header */}
      <div className="container mx-auto px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
        >
          <h1 className="text-4xl font-bold text-white mb-4 text-center">
            VeriRisk vs Existing DeFi Analytics Tools
          </h1>
          <p className="text-gray-400 text-center mb-8 max-w-2xl mx-auto">
            A comprehensive comparison of DeFi risk monitoring capabilities across leading platforms
          </p>
        </motion.div>
      </div>

      {/* Comparison Table */}
      <div className="container mx-auto px-4 pb-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="glass-card rounded-xl overflow-hidden"
        >
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="text-left p-4 text-gray-400 font-medium">Feature</th>
                  <th className="text-center p-4 text-gray-400 font-medium">
                    <div className="flex items-center justify-center gap-2">
                      <Shield className="w-4 h-4" />
                      DefiLlama
                    </div>
                  </th>
                  <th className="text-center p-4 text-gray-400 font-medium">
                    <div className="flex items-center justify-center gap-2">
                      <TrendingUp className="w-4 h-4" />
                      Nansen
                    </div>
                  </th>
                  <th className="text-center p-4 text-gray-400 font-medium">
                    <div className="flex items-center justify-center gap-2">
                      <AlertTriangle className="w-4 h-4" />
                      Gauntlet
                    </div>
                  </th>
                  <th className="text-center p-4 text-gray-400 font-medium bg-gradient-to-r from-purple-600 to-blue-600 bg-clip-text text-transparent">
                    <div className="flex items-center justify-center gap-2">
                      <Shield className="w-4 h-4" />
                      VeriRisk
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* Real-time monitoring */}
                <tr className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="p-4 text-white font-medium">Real-time monitoring</td>
                  <td className="p-4 text-center">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center bg-gradient-to-r from-purple-600/20 to-blue-600/20">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto shadow-lg shadow-green-500/50" />
                  </td>
                </tr>

                {/* Predictive ML (24h ahead) */}
                <tr className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="p-4 text-white font-medium">Predictive ML (24h ahead)</td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <AlertTriangle className="w-5 h-5 text-yellow-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center bg-gradient-to-r from-purple-600/20 to-blue-600/20">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto shadow-lg shadow-green-500/50" />
                  </td>
                </tr>

                {/* Explainable AI (SHAP) */}
                <tr className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="p-4 text-white font-medium">Explainable AI (SHAP)</td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center bg-gradient-to-r from-purple-600/20 to-blue-600/20">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto shadow-lg shadow-green-500/50" />
                  </td>
                </tr>

                {/* On-chain verified predictions */}
                <tr className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="p-4 text-white font-medium">On-chain verified predictions</td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center bg-gradient-to-r from-purple-600/20 to-blue-600/20">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto shadow-lg shadow-green-500/50" />
                  </td>
                </tr>

                {/* Cryptographic signatures */}
                <tr className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="p-4 text-white font-medium">Cryptographic signatures</td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center bg-gradient-to-r from-purple-600/20 to-blue-600/20">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto shadow-lg shadow-green-500/50" />
                  </td>
                </tr>

                {/* Automated emergency response */}
                <tr className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="p-4 text-white font-medium">Automated emergency response</td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center bg-gradient-to-r from-purple-600/20 to-blue-600/20">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto shadow-lg shadow-green-500/50" />
                  </td>
                </tr>

                {/* Open source */}
                <tr className="border-b border-white/5 hover:bg-white/5 transition-colors">
                  <td className="p-4 text-white font-medium">Open source</td>
                  <td className="p-4 text-center">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center bg-gradient-to-r from-purple-600/20 to-blue-600/20">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto shadow-lg shadow-green-500/50" />
                  </td>
                </tr>

                {/* Free to use */}
                <tr className="hover:bg-white/5 transition-colors">
                  <td className="p-4 text-white font-medium">Free to use</td>
                  <td className="p-4 text-center">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center">
                    <XCircle className="w-5 h-5 text-red-400 mx-auto" />
                  </td>
                  <td className="p-4 text-center bg-gradient-to-r from-purple-600/20 to-blue-600/20">
                    <CheckCircle className="w-5 h-5 text-green-400 mx-auto shadow-lg shadow-green-500/50" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Tagline */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.8 }}
            className="text-center py-8"
          >
            <div className="inline-block">
              <div className="text-2xl font-bold text-white mb-2">
                4 capabilities. 0 competitors. 1 solution.
              </div>
              <div className="text-lg text-defi-primary font-medium">
                Only VeriRisk combines all four pillars:
              </div>
              <div className="text-lg text-white">
                Prediction + Explainability + Verification + Automation
              </div>
            </div>
          </motion.div>
        </motion.div>
      </div>

      {/* Back to Dashboard */}
      <div className="container mx-auto px-4 py-8">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 1.0 }}
        >
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-6 py-3 bg-defi-primary text-white rounded-lg hover:bg-defi-primary/80 transition-colors"
          >
            <Shield className="w-4 h-4" />
            Back to Dashboard
          </Link>
        </motion.div>
      </div>
    </div>
  );
}
