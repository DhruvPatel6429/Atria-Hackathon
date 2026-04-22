import { LineChart, Line, ResponsiveContainer } from 'recharts';

interface SparklineChartProps {
  data: number[];
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
}

export default function SparklineChart({ data, riskLevel }: SparklineChartProps) {
  const getLineColor = () => {
    switch (riskLevel) {
      case 'LOW':
        return '#10b981';
      case 'MEDIUM':
        return '#f59e0b';
      case 'HIGH':
        return '#ef4444';
      default:
        return '#6b7280';
    }
  };

  const getAreaColor = () => {
    switch (riskLevel) {
      case 'LOW':
        return '#10b98120';
      case 'MEDIUM':
        return '#f59e0b20';
      case 'HIGH':
        return '#ef444420';
      default:
        return '#6b728020';
    }
  };

  if (!data || data.length === 0) {
    return (
      <div className="w-full h-[60px] flex items-center justify-center">
        <div className="text-xs text-gray-500">No data</div>
      </div>
    );
  }

  const chartData = data.map((value, index) => ({
    value,
    index,
  }));

  return (
    <ResponsiveContainer width="100%" height={60}>
      <LineChart data={chartData}>
        <Line
          type="monotone"
          dataKey="value"
          stroke={getLineColor()}
          strokeWidth={2}
          dot={false}
          animationDuration={300}
        />
        <Line
          type="monotone"
          dataKey="value"
          stroke={getLineColor()}
          fill={getAreaColor()}
          fillOpacity={0.2}
          strokeWidth={0}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
