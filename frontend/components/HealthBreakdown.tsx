import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

interface HealthBreakdownProps {
  shapValues: any[];
  compact?: boolean;
}

interface HealthMetric {
  name: string;
  value: number;
  color: string;
  icon: string;
}

export default function HealthBreakdown({ shapValues, compact = false }: HealthBreakdownProps) {
  const calculateHealthMetrics = (): HealthMetric[] => {
    if (!shapValues || shapValues.length === 0) {
      return [
        { name: 'Liquidity Health', value: 0, color: '#6b7280', icon: '💧' },
        { name: 'Reserve Balance', value: 0, color: '#6b7280', icon: '⚖️' },
        { name: 'Volatility Risk',  value: 0, color: '#6b7280', icon: '📊' },
        { name: 'Volume Anomaly',   value: 0, color: '#6b7280', icon: '📈' },
        { name: 'Trend Momentum',   value: 0, color: '#6b7280', icon: '🔄' },
      ];
    }

    const metrics: HealthMetric[] = [];

    shapValues.forEach((feature: any) => {
      const impact = Math.abs(feature.impact || 0);
      const normalizedValue = Math.min(100, Math.round(impact * 20));

      switch (feature.feature) {
        case 'tvl_change_6h':
        case 'tvl_change_24h':
          metrics.push({
            name: 'Liquidity Health',
            value: Math.max(0, 100 - normalizedValue),
            color: normalizedValue > 50 ? '#ef4444' : '#10b981',
            icon: '💧',
          });
          break;

        case 'reserve_imbalance':
        case 'reserve_imbalance_rate':
          metrics.push({
            name: 'Reserve Balance',
            value: Math.max(0, 100 - normalizedValue),
            color: normalizedValue > 50 ? '#ef4444' : '#10b981',
            icon: '⚖️',
          });
          break;

        case 'volatility_6h':
        case 'volatility_24h':
        case 'volatility_ratio':
          metrics.push({
            name: 'Volatility Risk',
            value: Math.max(0, 100 - normalizedValue),
            color: normalizedValue > 50 ? '#ef4444' : '#10b981',
            icon: '📊',
          });
          break;

        case 'volume_spike_ratio':
          metrics.push({
            name: 'Volume Anomaly',
            value: Math.max(0, 100 - normalizedValue),
            color: normalizedValue > 50 ? '#ef4444' : '#10b981',
            icon: '📈',
          });
          break;

        case 'tvl_acceleration':
        case 'early_warning_score':
          metrics.push({
            name: 'Trend Momentum',
            value: Math.max(0, 100 - normalizedValue),
            color: normalizedValue > 50 ? '#ef4444' : '#10b981',
            icon: '🔄',
          });
          break;
      }
    });

    return metrics;
  };

  const metrics = calculateHealthMetrics();

  return (
    <div className="glass-card p-6">
      <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
        <span className="text-defi-primary">Risk Component Breakdown</span>
        <span className="text-sm text-gray-400 ml-2">Powered by SHAP feature attribution</span>
      </h3>

      {!shapValues || shapValues.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12">
          <div className="text-gray-500 text-center">
            <p className="text-sm mb-2">No risk components analyzed yet</p>
            <p className="text-xs text-gray-600">Run a prediction to generate SHAP-based risk breakdown</p>
          </div>
        </div>
      ) : (
        <>
          {/* Bar Chart */}
          <ResponsiveContainer width="100%" height={compact ? 220 : 300}>
            <BarChart data={metrics}>
              <XAxis
                dataKey="name"
                tick={{ fill: '#9ca3af', fontSize: 12 }}
                axisLine={false}
              />
              <YAxis
                tick={{ fill: '#9ca3af', fontSize: 12 }}
                axisLine={false}
                domain={[0, 100]}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const d = payload[0].payload as HealthMetric;
                  return (
                    <div className="bg-dark-800 p-3 rounded-lg shadow-lg border border-white/10">
                      <div className="text-white font-medium mb-1">{d.name}</div>
                      <div className="text-2xl font-bold" style={{ color: d.color }}>
                        {d.value}
                      </div>
                      <div className="text-xs text-gray-400">Health Score</div>
                    </div>
                  );
                }}
              />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {metrics.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>

          {/* Metric Cards */}
          <div className={`mt-6 grid gap-4 ${compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 md:grid-cols-5'}`}>
        {metrics.map((metric, index) => (
          <div
            key={index}
            className="flex items-center gap-3 p-3 bg-dark-800/50 rounded-lg border border-white/10"
          >
            <span className="text-2xl">{metric.icon}</span>
            <div className="flex-1">
              <div className="text-white font-medium text-sm">{metric.name}</div>
              <div className="text-xs text-gray-500">Contribution to overall risk</div>
            </div>
            <div className="text-right">
              <div
                className={`text-2xl font-bold ${
                  metric.value >= 70
                    ? 'text-red-400'
                    : metric.value >= 40
                    ? 'text-yellow-400'
                    : 'text-green-400'
                }`}
              >
                {metric.value}
              </div>
            </div>
          </div>
        ))}
        </div>
        </>
      )}
    </div>
  );
}
