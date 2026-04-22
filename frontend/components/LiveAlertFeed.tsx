import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import { AlertTriangle, TrendingUp, Activity } from 'lucide-react';

interface Alert {
  alert_id: number;
  pool_id: string;
  protocol_name: string;
  alert_type: string;
  message: string;
  risk_score_before?: number;
  risk_score_after: number;
  risk_level: string;
  timestamp: string;
  severity: string;
}

interface LiveAlertFeedProps {
  alerts: Alert[];
  loading?: boolean;
  error?: string;
}

export default function LiveAlertFeed({ alerts, loading, error }: LiveAlertFeedProps) {
  const [visibleAlerts, setVisibleAlerts] = useState<Alert[]>([]);
  const feedRef = useRef<HTMLDivElement>(null);
  const previousAlertIds = useRef<Set<number>>(new Set());

  // Filter to show only 20 most recent alerts
  const displayAlerts = alerts.slice(0, 20);

  useEffect(() => {
    // Detect new alerts by comparing with previous IDs
    const currentAlertIds = new Set(alerts.map(a => a.alert_id));
    const newAlerts = alerts.filter(a => !previousAlertIds.current.has(a.alert_id));
    
    // Update visible alerts with animation
    if (newAlerts.length > 0) {
      setVisibleAlerts(prev => [...newAlerts, ...prev]);
    }
    
    // Update previous alert IDs
    previousAlertIds.current = currentAlertIds;

    // Auto-scroll to show newest alert
    if (newAlerts.length > 0 && feedRef.current) {
      setTimeout(() => {
        feedRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }, 100);
    }
  }, [alerts]);

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'CRITICAL':
        return 'border-red-500 bg-red-500/10';
      case 'HIGH':
        return 'border-orange-500 bg-orange-500/10';
      case 'MEDIUM':
        return 'border-yellow-500 bg-yellow-500/10';
      case 'LOW':
        return 'border-blue-500 bg-blue-500/10';
      default:
        return 'border-gray-500 bg-gray-500/10';
    }
  };

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case 'CRITICAL':
        return AlertTriangle;
      case 'HIGH':
        return TrendingUp;
      case 'MEDIUM':
      return Activity;
      case 'LOW':
        return Activity;
      default:
        return AlertTriangle;
    }
  };

  const getSeverityTextColor = (severity: string) => {
    switch (severity) {
      case 'CRITICAL':
        return 'text-red-400';
      case 'HIGH':
        return 'text-orange-400';
      case 'MEDIUM':
        return 'text-yellow-400';
      case 'LOW':
        return 'text-blue-400';
      default:
        return 'text-gray-400';
    }
  };

  if (error) {
    return (
      <div className="p-4 text-center text-red-400">
        <AlertTriangle className="w-6 h-6 mx-auto mb-2" />
        <p>Failed to load alerts: {error}</p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 px-4">
        <h2 className="text-lg font-semibold text-white flex items-center gap-2">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500" />
          </span>
          🔴 Live Risk Feed
        </h2>
        <span className="text-xs text-gray-500">
          {displayAlerts.length} recent alert{displayAlerts.length !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Alert Feed */}
      <div 
        ref={feedRef}
        className="flex-1 overflow-y-auto space-y-2 px-4"
        style={{ maxHeight: '600px' }}
      >
        {loading ? (
          <div className="space-y-2">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="p-4 glass-card rounded-lg animate-pulse">
                <div className="h-4 bg-gray-700 rounded mb-2 w-32" />
                <div className="h-3 bg-gray-700 rounded w-48" />
                <div className="h-2 bg-gray-700 rounded w-40" />
              </div>
            ))}
          </div>
        ) : displayAlerts.length === 0 ? (
          <div className="text-center py-8 text-gray-400">
            <AlertTriangle className="w-8 h-8 mx-auto mb-4 opacity-50" />
            <p>No active alerts</p>
            <p className="text-sm text-gray-500">
              System monitoring all protocols for risk events
            </p>
          </div>
        ) : (
          <AnimatePresence>
            {displayAlerts.map((alert, index) => {
              const isNew = visibleAlerts.includes(alert);
              const SeverityIcon = getSeverityIcon(alert.severity);
              const borderColor = getSeverityColor(alert.severity);
              const textColor = getSeverityTextColor(alert.severity);

              return (
                <motion.div
                  key={alert.alert_id}
                  initial={{ 
                    opacity: 0, 
                    y: isNew ? -20 : 0,
                    scale: 0.9
                  }}
                  animate={{ 
                    opacity: 1, 
                    y: 0,
                    scale: 1
                  }}
                  transition={{ 
                    duration: 0.4, 
                    delay: isNew ? index * 0.05 : 0,
                    ease: "easeOut"
                  }}
                  className={`p-4 glass-card rounded-lg border-l-4 ${borderColor} ${
                    isNew ? 'shadow-lg' : ''
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-lg ${borderColor} border`}>
                        <SeverityIcon className={`w-5 h-5 ${textColor}`} />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-bold text-white text-sm">
                            {alert.protocol_name}
                          </span>
                          <span className={`text-xs px-2 py-1 rounded ${borderColor} ${textColor}`}>
                            {alert.alert_type.replace('_', ' ')}
                          </span>
                        </div>
                        <div className="text-white text-sm leading-relaxed">
                          {alert.message}
                        </div>
                        <div className="flex items-center gap-4 mt-2">
                          <div className="text-xs text-gray-400">
                            Risk: {alert.risk_score_before?.toFixed(1) || 'N/A'} → {alert.risk_score_after.toFixed(1)}
                          </div>
                          <div className="text-xs text-gray-400">
                            {formatDistanceToNow(new Date(alert.timestamp), { addSuffix: true })}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className={`text-lg font-bold ${textColor}`}>
                        {alert.risk_score_after.toFixed(1)}
                      </div>
                      <div className={`text-xs ${textColor} mt-1`}>
                        {alert.risk_level}
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
