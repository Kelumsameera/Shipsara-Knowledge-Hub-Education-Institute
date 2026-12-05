'use client';
// Loaded with next/dynamic so Recharts never blocks the first paint of the dashboard.
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const C = (n: number) => `var(--chart-${n})`;
const axis = { stroke: 'var(--muted-fg)', fontSize: 12, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--fg)', fontSize: 13 }, cursor: { fill: 'var(--secondary)' } };
const grid = <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />;

export type Series = { key: string; label: string; colour?: number };

export function StackedBars({ data, x, series, label }: { data: any[]; x: string; series: Series[]; label: string }) {
  return (
    <div className="chart" role="img" aria-label={label}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          {grid}<XAxis dataKey={x} {...axis} /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} />
          <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
          {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} stackId="a" fill={C(s.colour ?? i + 1)} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={36} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendArea({ data, x, y, label, name, format }: { data: any[]; x: string; y: string; label: string; name: string; format?: (v: number) => string }) {
  return (
    <div className="chart" role="img" aria-label={label}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
          <defs><linearGradient id={`g-${y}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C(1)} stopOpacity={0.28} /><stop offset="100%" stopColor={C(1)} stopOpacity={0} /></linearGradient></defs>
          {grid}<XAxis dataKey={x} {...axis} /><YAxis allowDecimals={false} {...axis} tickFormatter={format} width={format ? 64 : 40} />
          <Tooltip {...tip} formatter={(v) => [format ? format(Number(v)) : String(v), name]} />
          <Area type="monotone" dataKey={y} name={name} stroke={C(1)} strokeWidth={2} fill={`url(#g-${y})`} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HBars({ data, label, name }: { data: { name: string; count: number }[]; label: string; name: string }) {
  return (
    <div className="chart" role="img" aria-label={label} style={{ height: Math.max(160, data.length * 30 + 20) }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
          <XAxis type="number" allowDecimals={false} {...axis} /><YAxis type="category" dataKey="name" width={130} {...axis} />
          <Tooltip {...tip} formatter={(v) => [String(v), name]} />
          <Bar dataKey="count" name={name} fill={C(1)} radius={[0, 4, 4, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Donut({ data, label, format }: { data: { name: string; value: number; colour: number }[]; label: string; format?: (v: number) => string }) {
  const total = data.reduce((n, d) => n + d.value, 0);
  return (
    <div className="chart" role="img" aria-label={label}>
      <ResponsiveContainer>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="82%" paddingAngle={2} stroke="var(--card)">
            {data.map((d) => <Cell key={d.name} fill={C(d.colour)} />)}
          </Pie>
          <Tooltip {...tip} formatter={(v, n) => [`${format ? format(Number(v)) : v} (${total ? Math.round((Number(v) / total) * 100) : 0}%)`, n]} />
          <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
