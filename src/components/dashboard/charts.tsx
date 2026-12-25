"use client";

import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Panel } from "@/components/shared";

export type Series = { key: string; label: string };
type Row = Record<string, string | number>;
const COLORS = ["var(--chart-1)", "var(--chart-2)"];
const axis = { tick: { fill: "var(--muted-foreground)", fontSize: 12 }, tickLine: false, axisLine: false } as const;
const tip = {
  contentStyle: { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--popover-foreground)" },
  itemStyle: { color: "var(--popover-foreground)" }, labelStyle: { color: "var(--muted-foreground)" }, isAnimationActive: false,
};

/** A chart in a panel, with the same numbers available as a table for keyboard and screen reader users. */
export function ChartPanel({ title, note, series, rows, labelKey, empty, children, className }: {
  title: string; note?: string; series: Series[]; rows: Row[]; labelKey: string; empty: string; children: React.ReactNode; className?: string;
}) {
  const hasData = rows.some((r) => series.some((s) => Number(r[s.key]) > 0));
  return (
    <Panel title={title} className={className}>
      {note && <p className="-mt-2 mb-2 text-xs text-muted-foreground">{note}</p>}
      {!hasData ? <p className="flex h-40 items-center justify-center text-center text-sm text-muted-foreground">{empty}</p> : <>
        {series.length > 1 && <ul className="mb-2 flex gap-4 text-xs text-muted-foreground">{series.map((s, i) => <li key={s.key} className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-sm" style={{ background: COLORS[i] }} />{s.label}</li>)}</ul>}
        <div aria-hidden>{children}</div>
        <details className="no-print mt-2 text-xs"><summary className="cursor-pointer text-muted-foreground">View as table</summary>
          <div className="mt-2 max-h-48 overflow-auto"><table className="w-full"><caption className="sr-only">{title}</caption><thead><tr><th scope="col" className="text-left font-medium">Name</th>{series.map((s) => <th key={s.key} scope="col" className="text-right font-medium">{s.label}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i} className="border-t"><th scope="row" className="py-1 text-left font-normal">{r[labelKey]}</th>{series.map((s) => <td key={s.key} className="text-right tabular-nums">{r[s.key]}</td>)}</tr>)}</tbody></table></div></details>
      </>}
    </Panel>
  );
}

export function TrendChart({ rows, x, series }: { rows: Row[]; x: string; series: Series }) {
  return <ResponsiveContainer width="100%" height={220}><LineChart data={rows} margin={{ left: -24, right: 24, top: 8 }}>
    <CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey={x} {...axis} minTickGap={28} /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} cursor={{ stroke: "var(--border)" }} />
    <Line type="linear" dataKey={series.key} name={series.label} stroke={COLORS[0]} strokeWidth={2} dot={rows.length < 10 ? { r: 4, strokeWidth: 0, fill: COLORS[0] } : false} activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }} isAnimationActive={false} /></LineChart></ResponsiveContainer>;
}

export function ColumnChart({ rows, x, series }: { rows: Row[]; x: string; series: Series[] }) {
  return <ResponsiveContainer width="100%" height={220}><BarChart data={rows} margin={{ left: -24, right: 4, top: 8 }} barGap={2}>
    <CartesianGrid vertical={false} stroke="var(--border)" /><XAxis dataKey={x} {...axis} interval="preserveStartEnd" /><YAxis allowDecimals={false} {...axis} /><Tooltip {...tip} cursor={{ fill: "var(--muted)" }} />
    {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={COLORS[i]} maxBarSize={18} radius={[4, 4, 0, 0]} isAnimationActive={false} />)}</BarChart></ResponsiveContainer>;
}

/** Ranked horizontal bars with the value at the end of each bar. */
export function RankChart({ rows, y, series, unit = "", max }: { rows: Row[]; y: string; series: Series; unit?: string; max?: number }) {
  return <ResponsiveContainer width="100%" height={Math.max(120, rows.length * 34 + 12)}><BarChart data={rows} layout="vertical" margin={{ left: 0, right: 44, top: 4, bottom: 4 }}>
    <XAxis type="number" hide domain={[0, max ?? "dataMax"]} /><YAxis type="category" dataKey={y} width={112} {...axis} tickFormatter={(v: string) => (v.length > 16 ? `${v.slice(0, 15)}…` : v)} /><Tooltip {...tip} cursor={{ fill: "var(--muted)" }} formatter={(v) => `${v}${unit}`} />
    <Bar dataKey={series.key} name={series.label} fill={COLORS[0]} maxBarSize={16} radius={[0, 4, 4, 0]} background={max ? { fill: "var(--secondary)", radius: 4 } : undefined} isAnimationActive={false}><LabelList dataKey={series.key} position="right" formatter={(v) => `${v}${unit}`} style={{ fill: "var(--foreground)", fontSize: 12 }} /></Bar></BarChart></ResponsiveContainer>;
}
