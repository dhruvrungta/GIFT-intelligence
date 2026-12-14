import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Label, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis, Legend as RLegend } from "recharts";
import { Bookmark, Download, Lightbulb, Plus, Save, Search, Trash2, X } from "lucide-react";
import { DATA, FUND_BY_ID, FUNDS, fxOn, hasRiskSeries, META, navSeries } from "../lib/data";
import { fmtDate, fmtPct, fmtUsd, fmtUsdM, isNA, tone } from "../lib/format";
import { correlation, drawdownSeries, indexed, toInr, totalReturn, type Pt } from "../lib/metrics";
import { saveFile, toCsv } from "../lib/platform";
import { actions, useStore } from "../lib/store";
import type { Fund } from "../lib/types";
import { Page, PageHeader } from "../components/page";
import { ChartTip, GRID, Legend, SERIES, TimeChart } from "../components/charts";
import { CatChip, FundLink } from "../components/fund";
import { Callout, cx, Empty, InfoTip, MenuItem, NA, NameDialog, Panel, Popover, Segmented, Tip, useToast } from "../components/ui";

export function FundPicker({ onPick, exclude, label = "Add fund", disabled }: { onPick: (id: string) => void; exclude: string[]; label?: string; disabled?: boolean }) {
  const [q, setQ] = useState("");
  const list = FUNDS.filter((f) => !exclude.includes(f.id) && `${f.name} ${f.fme}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Popover width={360} trigger={({ toggle }) => <button className="btn btn-sm" onClick={toggle} disabled={disabled}><Plus size={12} />{label}</button>}>
      {(close) => (
        <div>
          <div className="p-2 border-b border-line relative">
            <Search size={13} className="absolute left-4 top-1/2 -translate-y-1/2 text-faint" />
            <input autoFocus className="input h-7 pl-7 text-xs" placeholder="Search 75 researched funds" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="max-h-72 overflow-auto py-1">
            {list.map((f) => (
              <button key={f.id} className="w-full text-left px-3 py-1.5 hover:bg-hover" onClick={() => { onPick(f.id); close(); setQ(""); }}>
                <div className="text-sm truncate">{f.name}</div>
                <div className="text-2xs text-faint truncate">{f.categoryShort} · {f.fme}{navSeries(f.id) ? " · NAV series" : ""}</div>
              </button>
            ))}
            {!list.length && <div className="px-3 py-2 text-xs text-mute">No matches</div>}
          </div>
        </div>
      )}
    </Popover>
  );
}

const reported = (f: Fund) => ({ r1m: f.perf.r1m, r3m: f.perf.r3m, r6m: f.perf.r6m, r1y: f.perf.r1y, rsi: f.perf.rsi });
const volOf = (f: Fund) => f.perf.vol1y ?? f.perf.volsi;

type RowDef = { label: string; tip?: string; get: (f: Fund) => ReactNode; num?: (f: Fund) => number | null; better?: "low" | "high" };
const ROWS: { group: string; rows: RowDef[] }[] = [
  { group: "Identity", rows: [
    { label: "Category", get: (f) => <CatChip cat={f.categoryShort} /> },
    { label: "Manager", get: (f) => f.fme ?? <NA /> },
    { label: "Strategy", get: (f) => f.strategy ?? <NA /> },
    { label: "Benchmark", get: (f) => f.benchmark ?? <NA /> },
    { label: "Inception", get: (f) => f.inception ?? <NA /> },
  ] },
  { group: "Performance (USD, reported)", rows: [
    { label: "1M", num: (f) => f.perf.r1m, better: "high", get: (f) => (f.perf.r1m === null ? <NA /> : <span className={tone(f.perf.r1m)}>{fmtPct(f.perf.r1m)}</span>) },
    { label: "3M", num: (f) => f.perf.r3m, better: "high", get: (f) => (f.perf.r3m === null ? <NA /> : <span className={tone(f.perf.r3m)}>{fmtPct(f.perf.r3m)}</span>) },
    { label: "6M", num: (f) => f.perf.r6m, better: "high", get: (f) => (f.perf.r6m === null ? <NA /> : <span className={tone(f.perf.r6m)}>{fmtPct(f.perf.r6m)}</span>) },
    { label: "1Y", num: (f) => f.perf.r1y, better: "high", get: (f) => (f.perf.r1y === null ? <NA why="Younger than one year or not published." /> : <span className={tone(f.perf.r1y)}>{fmtPct(f.perf.r1y)}</span>) },
    { label: "Since inception", tip: "Cumulative since each fund's own launch: periods differ.", num: (f) => f.perf.rsi, get: (f) => (f.perf.rsi === null ? <NA /> : <span className={tone(f.perf.rsi)}>{fmtPct(f.perf.rsi)}</span>) },
    { label: "As of", get: (f) => (f.perf.asOf ? fmtDate(f.perf.asOf) : <NA />) },
  ] },
  { group: "Risk", rows: [
    { label: "Volatility", tip: "Annualised; 1Y where available, else since inception (secondary source).", num: volOf, better: "low", get: (f) => (volOf(f) === null ? <NA /> : `${volOf(f)!.toFixed(2)}%`) },
    { label: "Liquidity", get: (f) => f.liquidity ?? <NA /> },
    { label: "Currency", get: (f) => f.currency ?? <NA /> },
  ] },
  { group: "Fees", rows: [
    { label: "TER (disclosed)", get: (f) => (isNA(f.fees.ter) ? <NA /> : <span className="text-xs">{f.fees.ter}</span>) },
    { label: "All-in cost (est.)", tip: "Model estimate combining disclosed TER and underlying costs.", num: (f) => f.fees.terAllIn, better: "low", get: (f) => (f.fees.terAllIn === null ? <NA /> : `${f.fees.terAllIn.toFixed(2)}%`) },
    { label: "Performance fee", get: (f) => (isNA(f.fees.perf) ? <NA /> : <span className="text-xs">{f.fees.perf}</span>) },
    { label: "Exit load", get: (f) => (isNA(f.eligibility.exit) ? <NA /> : <span className="text-xs">{f.eligibility.exit}</span>) },
  ] },
  { group: "Liquidity & eligibility", rows: [
    { label: "Minimum", num: (f) => f.eligibility.minUSD, better: "low", get: (f) => (f.eligibility.minUSD === null ? <NA /> : fmtUsd(f.eligibility.minUSD)) },
    { label: "Redemption", get: (f) => f.eligibility.redemption ?? <NA /> },
    { label: "Lock-in", get: (f) => f.eligibility.lockin ?? <NA /> },
    { label: "Resident Indians", get: (f) => (f.residentAccess === "yes" ? <span className="text-pos">Yes (LRS)</span> : f.residentAccess === "no" ? <span className="text-neg">No</span> : <NA why="Not stated in public documents." />) },
    { label: "Accredited only", get: (f) => (isNA(f.eligibility.accredited) ? <NA /> : <span className="text-xs">{f.eligibility.accredited}</span>) },
    { label: "AUM", get: (f) => (f.aum.usdM === null ? <NA /> : <span>{fmtUsdM(f.aum.usdM)}{f.aum.isMaster && <span className="text-2xs text-warn"> master</span>}</span>) },
    { label: "Data completeness", num: (f) => f.quality.score * 100, get: (f) => `${Math.round(f.quality.score * 100)}%` },
  ] },
];

/** Metric-by-metric observations. Never ranks a fund overall. */
function insights(fs: Fund[]): string[] {
  const out: string[] = [];
  const named = (xs: Fund[]) => xs.map((f) => f.name).join(", ");
  const extreme = (label: string, get: (f: Fund) => number | null, better: "low" | "high", fmt: (v: number) => string) => {
    const have = fs.filter((f) => get(f) !== null);
    if (have.length < 2) return;
    const sorted = [...have].sort((a, b) => (better === "low" ? get(a)! - get(b)! : get(b)! - get(a)!));
    const missing = fs.length - have.length;
    out.push(`${label}: ${sorted[0].name} ${better === "low" ? "is lowest" : "is highest"} at ${fmt(get(sorted[0])!)}, against ${fmt(get(sorted[sorted.length - 1])!)} for ${sorted[sorted.length - 1].name}.${missing ? ` ${missing} fund${missing > 1 ? "s do" : " does"} not disclose this.` : ""}`);
  };
  extreme("Estimated all-in cost", (f) => f.fees.terAllIn, "low", (v) => `${v.toFixed(2)}%`);
  extreme("Minimum ticket", (f) => f.eligibility.minUSD, "low", (v) => fmtUsd(v));
  extreme("Reported volatility", volOf, "low", (v) => `${v.toFixed(1)}%`);
  const lrs = fs.filter((f) => f.residentAccess === "yes"), nolrs = fs.filter((f) => f.residentAccess === "no");
  if (lrs.length && lrs.length < fs.length) out.push(`Resident Indians can invest via LRS only in ${named(lrs)}.${nolrs.length ? ` ${named(nolrs)} exclude${nolrs.length === 1 ? "s" : ""} residents.` : ""}`);
  const locks = fs.filter((f) => /\d.*(year|month)/i.test(f.eligibility.lockin ?? ""));
  if (locks.length) out.push(`Lock-in applies to ${locks.map((f) => `${f.name} (${f.eligibility.lockin})`).join("; ")}.`);
  const closed = fs.filter((f) => f.liquidity === "Closed-ended" || f.liquidity === "Fund term");
  if (closed.length) out.push(`${named(closed)} ${closed.length > 1 ? "are" : "is"} closed-ended: capital is returned through distributions, not on demand.`);
  const master = fs.filter((f) => f.perfBasis);
  if (master.length) out.push(`Published long-term returns for ${named(master)} belong to the ${master.length > 1 ? "master or underlying funds" : `${master[0].perfBasis} fund`}, not the GIFT vehicle. Compare feeder returns only over the feeder's own life.`);
  const inc = fs.filter((f) => f.inceptionDate).sort((a, b) => b.inceptionDate!.localeCompare(a.inceptionDate!));
  if (inc.length >= 2) out.push(`Track records differ: ${inc[0].name} launched ${fmtDate(inc[0].inceptionDate)}, ${inc[inc.length - 1].name} ${fmtDate(inc[inc.length - 1].inceptionDate)}. Since-inception figures cover different periods.`);
  const series = fs.filter((f) => hasRiskSeries(f.id));
  for (let i = 0; i < series.length; i++) for (let j = i + 1; j < series.length; j++) {
    const c = correlation(navSeries(series[i].id)!.points, navSeries(series[j].id)!.points);
    if (c) out.push(`Daily returns of ${series[i].name} and ${series[j].name} have a correlation of ${c.rho.toFixed(2)} over ${c.n} common trading days.`);
  }
  out.push("Each observation covers one metric. No fund is better on every dimension, and suitability depends on the investor's mandate.");
  return out;
}

export default function Compare() {
  const ids = useStore((s) => s.compare);
  const saved = useStore((s) => s.savedComparisons);
  const toast = useToast();
  const [ccy, setCcy] = useState<"USD" | "INR">("USD");
  const [saveOpen, setSaveOpen] = useState(false);
  const fs = ids.map((id) => FUND_BY_ID[id]).filter(Boolean);
  const color = (id: string) => SERIES[ids.indexOf(id) % 5];

  const seriesFunds = fs.filter((f) => hasRiskSeries(f.id));
  const navData = useMemo(() => {
    if (!seriesFunds.length) return [];
    const start = seriesFunds.map((f) => navSeries(f.id)!.points[0][0]).sort().pop()!;
    return seriesFunds.map((f) => {
      let pts = navSeries(f.id)!.points.filter((p) => p[0] >= start) as Pt[];
      if (ccy === "INR") pts = toInr(pts, fxOn);
      return { f, pts };
    });
  }, [seriesFunds.map((f) => f.id).join(), ccy]); // eslint-disable-line react-hooks/exhaustive-deps

  const retData = ["r1m", "r3m", "r6m", "r1y", "rsi"].map((k) => {
    const row: Record<string, string | number | null> = { k: { r1m: "1M", r3m: "3M", r6m: "6M", r1y: "1Y", rsi: "Since incep." }[k]! };
    fs.forEach((f) => { row[f.id] = (reported(f) as Record<string, number | null>)[k]; });
    return row;
  });
  const scatter = fs.filter((f) => volOf(f) !== null && f.perf.rsi !== null);
  const noScatter = fs.filter((f) => !scatter.includes(f));
  const fees = fs.map((f) => ({ name: f.name, id: f.id, v: f.fees.terAllIn }));

  const exportCsv = async () => {
    const rows: (string | number | null)[][] = [["Metric", ...fs.map((f) => f.name)]];
    ROWS.forEach((g) => g.rows.forEach((r) => rows.push([`${g.group}: ${r.label}`, ...fs.map((f) => (r.num ? r.num(f) : null) ?? textOf(r, f))])));
    const res = await saveFile("gift-comparison.csv", toCsv(rows), "text/csv");
    toast(res === "declined" ? "Download cancelled" : "Comparison exported", res === "declined" ? "warn" : "pos");
  };

  return (
    <Page>
      <PageHeader title="Comparison Studio" sub="Compare two to five researched funds side by side. Charts use only funds that have the underlying data; the rest are listed as unavailable."
        actions={<>
          <Popover align="right" width={280} trigger={({ toggle }) => <button className="btn" onClick={toggle}><Bookmark size={14} />Saved{saved.length > 0 && <span className="num text-mute">{saved.length}</span>}</button>}>
            {(close) => (
              <div className="py-1">
                {saved.length === 0 && <div className="px-3 py-2 text-xs text-mute">No saved comparisons yet.</div>}
                {saved.map((s) => (
                  <div key={s.id} className="flex items-center hover:bg-hover">
                    <button className="flex-1 text-left px-3 py-1.5 min-w-0" onClick={() => { actions.setCompare(s.funds); close(); toast(`Loaded “${s.name}”`); }}>
                      <div className="text-sm truncate">{s.name}</div><div className="text-2xs text-faint">{s.funds.length} funds</div>
                    </button>
                    <button className="btn btn-ghost btn-icon btn-sm mr-1" aria-label={`Delete ${s.name}`} onClick={() => actions.deleteComparison(s.id)}><Trash2 size={12} /></button>
                  </div>
                ))}
                <div className="border-t border-line my-1" />
                <MenuItem icon={<Plus size={13} />} onClick={() => { actions.setCompare(["ppsp", "ppnd", "bbus"]); close(); }}>Example: US equity options</MenuItem>
                <MenuItem icon={<Plus size={13} />} onClick={() => { actions.setCompare(["hflx", "ppif", "sund", "hn50"]); close(); }}>Example: India equity feeders</MenuItem>
              </div>
            )}
          </Popover>
          <button className="btn" disabled={fs.length < 2} onClick={() => setSaveOpen(true)}><Save size={14} />Save</button>
          <button className="btn" disabled={!fs.length} onClick={exportCsv}><Download size={14} />Export</button>
        </>} />

      <div className="panel p-3 flex flex-wrap items-center gap-2">
        {fs.map((f) => (
          <span key={f.id} className="inline-flex items-center gap-2 h-8 pl-2.5 pr-1 rounded-md border border-line bg-bg2 text-sm max-w-[280px]">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: color(f.id) }} />
            <FundLink id={f.id} className="truncate" />
            <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${f.name}`} onClick={() => actions.toggleCompare(f.id)}><X size={12} /></button>
          </span>
        ))}
        <FundPicker exclude={ids} onPick={(id) => actions.toggleCompare(id)} disabled={ids.length >= 5} label={ids.length >= 5 ? "Maximum 5" : "Add fund"} />
        <div className="flex-1" />
        {fs.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => actions.setCompare([])}>Clear</button>}
        <Segmented value={ccy} onChange={setCcy} options={[{ id: "USD", label: "USD" }, { id: "INR", label: "INR" }]} />
      </div>

      {fs.length < 2 ? (
        <div className="panel mt-3">
          <Empty icon={<Search size={22} />} title={fs.length ? "Add at least one more fund" : "Choose funds to compare"}
            action={<div className="flex gap-2 justify-center"><button className="btn" onClick={() => actions.setCompare(["ppsp", "ppnd", "bbus"])}>Load US equity example</button><a className="btn" href="#universe">Browse universe</a></div>}>
            Use Add fund above, or the compare button on any fund in the universe or a fund profile.
          </Empty>
        </div>
      ) : (
        <>
          <Panel className="mt-3" title="Insights" sub="Rule-based, one metric at a time" bodyClass="p-4">
            <ul className="flex flex-col gap-2">
              {insights(fs).map((t, i) => <li key={i} className="flex gap-2 text-sm"><Lightbulb size={14} className="text-warn shrink-0 mt-0.5" /><span className="text-mute">{t}</span></li>)}
            </ul>
          </Panel>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mt-3">
            <Panel title="Indexed NAV" sub={ccy === "INR" ? "Rebased to 100, in INR" : "Rebased to 100, in USD"}>
              {navData.length ? (
                <>
                  <TimeChart series={navData.map(({ f, pts }) => ({ key: f.id, name: f.name, points: indexed(pts), color: color(f.id) }))} fmt={(v) => v.toFixed(1)} height={250} />
                  <div className="mt-2"><Legend items={navData.map(({ f, pts }) => ({ name: f.name, color: color(f.id), note: fmtPct(totalReturn(pts)) }))} /></div>
                  <p className="text-2xs text-faint mt-2">Common start {fmtDate(navData[0].pts[0]?.[0])}. {fs.length - navData.length > 0 && `No daily NAV series for: ${fs.filter((f) => !hasRiskSeries(f.id)).map((f) => f.name).join(", ")}.`}</p>
                </>
              ) : <Callout tone="info">None of the selected funds has a daily NAV series. Only the three PPFAS funds have one in this dataset (the India Flexi Cap series is too short).</Callout>}
            </Panel>
            <Panel title="Drawdown" sub="From running peak, common period">
              {navData.length ? (
                <TimeChart series={navData.map(({ f, pts }) => ({ key: f.id, name: f.name, points: drawdownSeries(pts), color: color(f.id) }))} fmt={(v) => `${v.toFixed(1)}%`} height={250} />
              ) : <Callout tone="info">Drawdowns need a daily NAV series.</Callout>}
            </Panel>
            <Panel title="Reported returns" sub="USD, secondary aggregator, as of each fund's latest date">
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={retData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="k" axisLine={false} tickLine={false} />
                  <YAxis width={44} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
                  <Tooltip cursor={{ fill: "rgb(var(--hover))" }} content={<ChartTip fmt={(v) => fmtPct(v)} labelFmt={(l) => l} />} />
                  {fs.map((f) => <Bar key={f.id} dataKey={f.id} name={f.name} fill={color(f.id)} isAnimationActive={false} maxBarSize={16} />)}
                </BarChart>
              </ResponsiveContainer>
              <p className="text-2xs text-faint mt-1">Missing bars are N/A, not zero. {fs.filter((f) => !f.perf.source).map((f) => f.name).join(", ") && `No aggregator returns for: ${fs.filter((f) => !f.perf.source).map((f) => f.name).join(", ")}.`}</p>
            </Panel>
            <Panel title="Risk and return" sub="Since-inception return vs reported volatility">
              {scatter.length ? (
                <ResponsiveContainer width="100%" height={250}>
                  <ScatterChart margin={{ top: 12, right: 16, left: 0, bottom: 16 }}>
                    <CartesianGrid stroke={GRID} />
                    <XAxis type="number" dataKey="x" name="Volatility" unit="%" axisLine={false} tickLine={false} domain={["auto", "auto"]}><Label value="Volatility %" position="insideBottom" offset={-10} fill="rgb(var(--mute))" fontSize={11} /></XAxis>
                    <YAxis type="number" dataKey="y" name="Return" unit="%" width={48} axisLine={false} tickLine={false} />
                    <ZAxis range={[90, 90]} />
                    <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ active, payload }) => active && payload?.length ? (
                      <div className="rounded-md border border-line bg-bg2 px-2.5 py-2 text-xs shadow-xl">
                        <div className="text-fg font-medium">{(payload[0].payload as { name: string }).name}</div>
                        <div className="text-mute">Volatility {(payload[0].payload as { x: number }).x}% · Return {fmtPct((payload[0].payload as { y: number }).y)}</div>
                      </div>) : null} />
                    <RLegend wrapperStyle={{ display: "none" }} />
                    {scatter.map((f) => <Scatter key={f.id} name={f.name} data={[{ x: volOf(f), y: f.perf.rsi, name: f.name }]} fill={color(f.id)} isAnimationActive={false} />)}
                  </ScatterChart>
                </ResponsiveContainer>
              ) : <Callout tone="info">No selected fund reports both volatility and a since-inception return.</Callout>}
              <p className="text-2xs text-faint mt-1">Since-inception periods differ by fund, so positions are descriptive only.{noScatter.length > 0 && ` Not plotted (data not public): ${noScatter.map((f) => f.name).join(", ")}.`}</p>
            </Panel>
            <Panel title="Estimated all-in cost" sub="% per year; model estimate">
              <ResponsiveContainer width="100%" height={Math.max(120, fees.length * 40)}>
                <BarChart data={fees.filter((x) => x.v !== null)} layout="vertical" margin={{ top: 4, right: 40, left: 8, bottom: 0 }}>
                  <XAxis type="number" hide domain={[0, "dataMax"]} />
                  <YAxis type="category" dataKey="name" width={200} axisLine={false} tickLine={false} tick={{ fill: "rgb(var(--fg))", fontSize: 11.5 }} tickFormatter={(n: string) => (n.length > 30 ? n.slice(0, 29) + "…" : n)} />
                  <Tooltip cursor={{ fill: "rgb(var(--hover))" }} content={<ChartTip fmt={(v) => `${v.toFixed(2)}%`} labelFmt={(l) => l} />} />
                  <Bar dataKey="v" name="All-in cost" isAnimationActive={false} barSize={14} label={{ position: "right", fill: "rgb(var(--mute))", fontSize: 11, formatter: (v: number) => `${v.toFixed(2)}%` }}>
                    {fees.filter((x) => x.v !== null).map((x) => <Cell key={x.id} fill={color(x.id)} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              {fees.some((x) => x.v === null) && <p className="text-2xs text-faint mt-1">N/A (no single disclosed TER): {fees.filter((x) => x.v === null).map((x) => x.name).join(", ")}.</p>}
            </Panel>
            <CurrencySim funds={fs} color={color} />
          </div>

          <Panel className="mt-3" title="Side by side" bodyClass="p-0">
            <div className="overflow-x-auto">
              <table className="dt min-w-[760px]">
                <thead><tr><th className="w-44">Metric</th>{fs.map((f) => <th key={f.id}><span className="inline-flex items-center gap-1.5 normal-case tracking-normal text-xs text-fg"><span className="w-2 h-2 rounded-sm" style={{ background: color(f.id) }} />{f.name}</span></th>)}</tr></thead>
                <tbody>
                  {ROWS.map((g) => (
                    <Fragment key={g.group}>
                      <tr><td colSpan={fs.length + 1} className="label bg-bg2/60 !h-7">{g.group}</td></tr>
                      {g.rows.map((r) => {
                        const nums = r.num ? fs.map((f) => r.num!(f)) : [];
                        const valid = nums.filter((x): x is number => x !== null);
                        const best = r.better && valid.length >= 2 ? (r.better === "low" ? Math.min(...valid) : Math.max(...valid)) : null;
                        return (
                          <tr key={g.group + r.label}>
                            <td className="text-mute"><span className="inline-flex items-center gap-1">{r.label}{r.tip && <InfoTip content={r.tip} />}</span></td>
                            {fs.map((f, i) => (
                              <td key={f.id} className={cx("text-sm", r.num && "num")}>
                                <span className={cx(best !== null && nums[i] === best && "underline decoration-accent decoration-2 underline-offset-4")}>{r.get(f)}</span>
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2 text-2xs text-faint border-t border-line">Underline marks the lowest or highest value on that one metric among funds that disclose it. It is not an overall ranking.</div>
          </Panel>
        </>
      )}
      <NameDialog open={saveOpen} onClose={() => setSaveOpen(false)} title="Save comparison" initial={fs.map((f) => f.name.split(" ").slice(0, 2).join(" ")).join(" vs ")} onSave={(n) => { actions.saveComparison(n, ids); toast(`Saved “${n}”`, "pos"); }} />
    </Page>
  );
}

function textOf(r: RowDef, f: Fund): string {
  const map: Record<string, string | null> = {
    Category: f.categoryShort, Manager: f.fme, Strategy: f.strategy, Benchmark: f.benchmark, Inception: f.inception, "As of": f.perf.asOf,
    Liquidity: f.liquidity, Currency: f.currency, "TER (disclosed)": f.fees.ter, "Performance fee": f.fees.perf, "Exit load": f.eligibility.exit,
    Redemption: f.eligibility.redemption, "Lock-in": f.eligibility.lockin, "Resident Indians": f.residentAccess, "Accredited only": f.eligibility.accredited, AUM: f.aum.text,
  };
  const v = map[r.label];
  return isNA(v) ? "N/A" : String(v);
}

/** What an INR investor would have seen: USD NAV move × actual USD/INR move between two dates. */
function CurrencySim({ funds, color }: { funds: Fund[]; color: (id: string) => string }) {
  const fxFirst = DATA.fx[0][0], fxLast = DATA.fx[DATA.fx.length - 1][0];
  const [amount, setAmount] = useState(1000000);
  const [from, setFrom] = useState("2026-03-23");
  const to = fxLast;
  const fx0 = fxOn(from), fx1 = fxOn(to);
  const fxRet = fx0 && fx1 ? (fx1 / fx0 - 1) * 100 : null;
  const rows = funds.map((f) => {
    const s = navSeries(f.id);
    if (!s || !hasRiskSeries(f.id)) return { f, usd: null as number | null, reason: "No daily NAV series" };
    const p0 = s.points.find((p) => p[0] >= from), p1 = [...s.points].reverse().find((p) => p[0] <= to);
    if (!p0 || !p1 || p0[0] >= p1[0]) return { f, usd: null, reason: `Series starts ${fmtDate(s.points[0][0])}` };
    return { f, usd: (p1[1] / p0[1] - 1) * 100, reason: `${fmtDate(p0[0])} → ${fmtDate(p1[0])}` };
  });
  return (
    <Panel title="Currency simulator" sub="Actual NAVs and actual USD/INR fixings" bodyClass="p-4">
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">Invested (INR)</label><input type="number" className="input mt-1 num" value={amount} min={0} step={100000} onChange={(e) => setAmount(Math.max(0, +e.target.value))} /></div>
        <div><label className="label">Start date</label><input type="date" className="input mt-1" value={from} min={fxFirst} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></div>
      </div>
      <div className="mt-3 text-xs text-mute">USD/INR {fx0?.toFixed(2) ?? "N/A"} on {fmtDate(from)} → {fx1?.toFixed(2) ?? "N/A"} on {fmtDate(to)}: <span className={cx("num", tone(fxRet))}>{fmtPct(fxRet)}</span> currency effect for an INR investor.</div>
      <table className="dt mt-3">
        <thead><tr><th>Fund</th><th className="text-right">USD return</th><th className="text-right">INR return</th><th className="text-right">Value (INR)</th></tr></thead>
        <tbody>
          {rows.map(({ f, usd, reason }) => {
            const inr = usd !== null && fxRet !== null ? ((1 + usd / 100) * (1 + fxRet / 100) - 1) * 100 : null;
            return (
              <tr key={f.id}>
                <td><span className="inline-flex items-center gap-1.5 text-sm"><span className="w-2 h-2 rounded-sm" style={{ background: color(f.id) }} /><Tip content={reason}><span className="truncate max-w-[180px]">{f.name}</span></Tip></span></td>
                <td className={cx("num text-right", tone(usd))}>{usd === null ? <NA why={reason} /> : fmtPct(usd)}</td>
                <td className={cx("num text-right", tone(inr))}>{inr === null ? <NA why={reason} /> : fmtPct(inr)}</td>
                <td className="num text-right">{inr === null ? <NA why={reason} /> : `₹${Math.round(amount * (1 + inr / 100)).toLocaleString("en-IN")}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-2xs text-faint mt-2">Excludes TCS, taxes on redemption and FX conversion spreads. FX: {META.fxSource.name}.</p>
    </Panel>
  );
}
