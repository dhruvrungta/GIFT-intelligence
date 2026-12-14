import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import { fmtDate } from "../../lib/format";
import { cx } from "../ui";

export const SERIES = ["#4D9BFF", "#2FC4B2", "#E8B45A", "#A98BFF", "#F0868B"];
export const GRID = "rgb(var(--line) / 0.6)";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const tickDate = (d: string) => (d.length >= 7 ? `${MON[+d.slice(5, 7) - 1]} ${d.slice(2, 4)}` : d);

export function ChartTip({ active, payload, label, fmt, labelFmt }: { active?: boolean; payload?: { name: string; value: number; color: string; dataKey: string }[]; label?: string; fmt: (v: number) => string; labelFmt?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-bg2 px-2.5 py-2 text-xs shadow-xl min-w-[150px]">
      <div className="text-mute mb-1">{labelFmt ? labelFmt(String(label)) : fmtDate(String(label))}</div>
      {payload.filter((p) => p.value !== null && p.value !== undefined).map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 justify-between">
          <span className="flex items-center gap-1.5 text-fg truncate max-w-[200px]"><span className="w-2 h-2 rounded-sm shrink-0" style={{ background: p.color }} />{p.name}</span>
          <span className="num text-fg">{fmt(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

export interface Series { key: string; name: string; points: [string, number][]; color?: string; dashed?: boolean }

/** Multi-series time chart; series are merged on date and gaps are left as gaps (connectNulls off). */
export function TimeChart({ series, height = 260, fmt = (v) => v.toFixed(2), area = false, zero = false, yDomain }: { series: Series[]; height?: number; fmt?: (v: number) => string; area?: boolean; zero?: boolean; yDomain?: [number | string, number | string] }) {
  const data = useMemo(() => {
    const m = new Map<string, Record<string, number | string>>();
    series.forEach((s) => s.points.forEach(([d, v]) => {
      const row = m.get(d) ?? { d };
      row[s.key] = v;
      m.set(d, row);
    }));
    return [...m.values()].sort((a, b) => String(a.d).localeCompare(String(b.d)));
  }, [series]);
  const ticks = useMemo(() => {
    const firsts: string[] = [];
    let last = "";
    data.forEach((r) => { const m = String(r.d).slice(0, 7); if (m !== last) { firsts.push(String(r.d)); last = m; } });
    const step = Math.ceil(firsts.length / 8);
    return firsts.filter((_, i) => i % step === 0);
  }, [data]);
  const C = area ? AreaChart : LineChart;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <C data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="d" ticks={ticks} tickFormatter={tickDate} minTickGap={24} axisLine={false} tickLine={false} />
        <YAxis width={56} axisLine={false} tickLine={false} tickFormatter={(v) => fmt(v)} domain={yDomain ?? ["auto", "auto"]} />
        <Tooltip content={<ChartTip fmt={fmt} />} cursor={{ stroke: "rgb(var(--faint))", strokeDasharray: "3 3" }} />
        {zero && <ReferenceLine y={0} stroke="rgb(var(--faint))" />}
        {series.map((s, i) => area ? (
          <Area key={s.key} dataKey={s.key} name={s.name} type="linear" stroke={s.color ?? SERIES[i % 5]} fill={s.color ?? SERIES[i % 5]} fillOpacity={0.12} strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls={false} />
        ) : (
          <Line key={s.key} dataKey={s.key} name={s.name} type="linear" stroke={s.color ?? SERIES[i % 5]} strokeWidth={1.6} strokeDasharray={s.dashed ? "4 3" : undefined} dot={false} isAnimationActive={false} connectNulls={s.dashed} />
        ))}
      </C>
    </ResponsiveContainer>
  );
}

export function Legend({ items }: { items: { name: string; color: string; dashed?: boolean; note?: string }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
      {items.map((i) => (
        <span key={i.name} className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5" style={{ background: i.dashed ? `repeating-linear-gradient(90deg, ${i.color} 0 4px, transparent 4px 7px)` : i.color }} />
          <span className="text-fg">{i.name}</span>{i.note && <span className="text-faint">{i.note}</span>}
        </span>
      ))}
    </div>
  );
}

/** Horizontal bar list: compact, readable labels, values at the end. Clickable rows. */
export function BarList({ rows, total, onClick, active, fmt = (v) => String(v) }: { rows: { key: string; label: string; value: number; note?: string }[]; total?: number; onClick?: (k: string) => void; active?: string[]; fmt?: (v: number) => string }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="flex flex-col gap-1">
      {rows.map((r) => {
        const on = active?.includes(r.key);
        return (
          <button key={r.key} disabled={!onClick} onClick={() => onClick?.(r.key)}
            className={cx("group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded px-1.5 py-1 text-left", onClick && "hover:bg-hover", on && "bg-accent/10")}>
            <div className="min-w-0">
              <div className="flex items-center justify-between text-sm"><span className="truncate text-fg" title={r.label}>{r.label}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-line/60 overflow-hidden">
                <div className={cx("h-full rounded-full", on ? "bg-accent" : "bg-accent/70 group-hover:bg-accent")} style={{ width: `${(r.value / max) * 100}%` }} />
              </div>
            </div>
            <div className="text-right">
              <div className="num text-sm text-fg">{fmt(r.value)}</div>
              {total ? <div className="num text-2xs text-faint">{((r.value / total) * 100).toFixed(1)}%</div> : r.note ? <div className="text-2xs text-faint">{r.note}</div> : null}
            </div>
          </button>
        );
      })}
    </div>
  );
}

/** Small inline sparkline (no axes). */
export function Spark({ points, width = 90, height = 24 }: { points: [string, number][]; width?: number; height?: number }) {
  const [hover] = useState(false);
  if (points.length < 2) return null;
  const vs = points.map((p) => p[1]);
  const lo = Math.min(...vs), hi = Math.max(...vs);
  const d = points.map((p, i) => `${i ? "L" : "M"}${(i / (points.length - 1)) * width},${height - ((p[1] - lo) / (hi - lo || 1)) * (height - 2) - 1}`).join(" ");
  const up = vs[vs.length - 1] >= vs[0];
  return <svg width={width} height={height} className={hover ? "" : "opacity-90"}><path d={d} fill="none" stroke={up ? "rgb(var(--pos))" : "rgb(var(--neg))"} strokeWidth={1.3} /></svg>;
}
