/**
 * Bar chart used on the home screens. Lives in its own file so recharts (a large library) loads
 * only when a chart is on screen, not as part of the first page load. Import it with React.lazy.
 */
import React from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend, CartesianGrid } from 'recharts';

export interface BarsChartProps {
  data: Array<Record<string, string | number>>;
  bars: Array<{ key: string; name?: string; fill: string; radius?: [number, number, number, number] }>;
  format: (value: number) => string;
  margin?: { top?: number; right?: number; left?: number; bottom?: number };
  tooltipStyle?: React.CSSProperties;
}

export default function BarsChart({ data, bars, format, margin, tooltipStyle }: BarsChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={margin ?? { top: 5, right: 5, left: -15, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
        <XAxis dataKey="label" stroke="#5F7A6E" tick={{ fontSize: 10 }} />
        <YAxis stroke="#5F7A6E" tick={{ fontSize: 10 }} />
        <Tooltip formatter={(val: unknown) => [format(Number(val)), '']} contentStyle={tooltipStyle ?? { borderRadius: 12, fontSize: 11 }} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {bars.map((b) => (
          <Bar key={b.key} dataKey={b.key} name={b.name ?? b.key} fill={b.fill} radius={b.radius ?? [6, 6, 0, 0]} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
