import { useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import { ArrowLeft, Bot, ChevronDown, ChevronRight, Download, ExternalLink, FileText, FlaskConical, Globe, Landmark } from "lucide-react";
import { DATA, docsForFund, FUND_BY_ID, fxOn, hasRiskSeries, META, MIN_OBS, navSeries } from "../lib/data";
import { firstUrl, fmtDate, fmtNum, fmtPct, fmtUsd, host, isNA, safeUrl, tone } from "../lib/format";
import { annualVol, drawdownSeries, maxDrawdown, monthly, rolling, sharpe, sortino, toInr, totalReturn, type Pt } from "../lib/metrics";
import { saveFile, toCsv } from "../lib/platform";
import { docListCsv, researchNote } from "../lib/report";
import { actions, useStore } from "../lib/store";
import type { Fund, Verification } from "../lib/types";
import { Page } from "../components/page";
import { ChartTip, GRID, Legend, SERIES, TimeChart, tickDate } from "../components/charts";
import { CatChip, CompareButton, QualityBar, WatchButton } from "../components/fund";
import { Callout, cx, Empty, InfoTip, NA, Segmented, SourceLink, Stat, Tabs, Tip, useToast, VBadge, Dialog } from "../components/ui";

type Tab = "overview" | "performance" | "portfolio" | "fees" | "risk" | "eligibility" | "documents";

const CRIT: Record<string, string> = { ret: "Returns", cost: "Cost", tax: "Tax efficiency", acc: "Accessibility", mgr: "Manager", fitRetail: "Fit (retail)", fitInstitutional: "Fit (institutional)" };

function Val({ v, why }: { v: string | null | undefined; why?: string }) {
  return isNA(v) ? <NA why={why} /> : <>{v}</>;
}

function Fact({ label, value, status, src, date, tip }: { label: string; value: ReactNode; status?: Verification; src?: string | null; date?: string | null; tip?: string }) {
  return (
    <div className="rounded-md border border-line p-3 min-w-0">
      <div className="flex items-center justify-between gap-2"><span className="label flex items-center gap-1">{label}{tip && <InfoTip content={tip} />}</span>{status && <VBadge v={status} />}</div>
      <div className={cx("mt-1.5 font-medium break-words", typeof value === "string" && value.length > 28 ? "text-sm" : "text-base num")}>{value}</div>
      <div className="mt-1"><SourceLink src={src} date={date} /></div>
    </div>
  );
}

/** "Name 1.84%, Other 1.80%" -> [{name, pct}] when the text carries weights. */
function parseWeights(t: string | null): { name: string; pct: number }[] {
  if (!t) return [];
  const out: { name: string; pct: number }[] = [];
  const re = /([A-Za-z&][^,;:%]*?)\s+(\d{1,3}(?:\.\d+)?)%/g;
  let m;
  while ((m = re.exec(t))) out.push({ name: m[1].replace(/^(and|look-through|[0-9-]+:?)\s*/i, "").trim(), pct: +m[2] });
  return out.filter((x) => x.name.length > 1 && x.pct <= 100);
}

export default function FundProfile({ id }: { id: string }) {
  const f = FUND_BY_ID[id];
  const [tab, setTab] = useState<Tab>("overview");
  const toast = useToast();
  const [noteOpen, setNoteOpen] = useState(false);
  if (!f) {
    const s = DATA.schemes.find((x) => `sr-${x.sr}` === id);
    return (
      <Page>
        <Empty title="Fund not found" action={<a className="btn" href="#universe"><ArrowLeft size={14} />Back to Fund Universe</a>}>
          {s ? `${s.name} is in the IFSCA register but has no public documents, so no profile exists.` : "This link does not match a researched fund."}
        </Empty>
      </Page>
    );
  }
  const note = researchNote(f);
  const downloadDocs = async () => {
    const r = await saveFile(`${f.id}-documents.csv`, toCsv(docListCsv(f)), "text/csv");
    toast(r === "declined" ? "Download cancelled" : "Document list downloaded (links to the original files)", r === "declined" ? "warn" : "pos");
  };
  const downloadNote = async () => {
    const r = await saveFile(`${f.id}-research-note.md`, note, "text/markdown");
    toast(r === "declined" ? "Download cancelled" : "Research note downloaded", r === "declined" ? "warn" : "pos");
  };
  const eligibleLabel = f.retail ? "Retail scheme" : "Restricted";
  return (
    <Page>
      <a href="#universe" className="inline-flex items-center gap-1 text-xs text-mute hover:text-fg mb-3"><ArrowLeft size={12} />Fund Universe</a>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-3xl">
          <div className="flex flex-wrap items-center gap-1.5 mb-2">
            <CatChip cat={f.categoryShort} />
            {!f.retail && <span className="chip text-mute border-line">{eligibleLabel}</span>}
            {f.residentAccess === "yes" && <span className="chip text-pos border-pos/30">Resident Indians via LRS</span>}
            {f.residentAccess === "no" && <span className="chip text-neg border-neg/30">Not for resident Indians</span>}
            {f.currency && <span className="chip text-mute border-line num">{f.currency}</span>}
            <span className="chip text-mute border-line">{f.status ?? "Status N/A"}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{f.name}</h1>
          <div className="mt-1 text-sm text-mute">{f.fme ?? "Manager not disclosed"}{f.strategy && <> · {f.strategy}</>}</div>
          <div className="mt-1.5 text-xs text-faint">Last updated {fmtDate(f.observed)} · data completeness <span className="inline-flex align-middle"><QualityBar q={f.quality} /></span></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WatchButton id={f.id} size="md" />
          <CompareButton id={f.id} size="md" />
          <button className="btn" onClick={() => { actions.addHolding(f.id); toast(<span>Added to Portfolio Lab. <a className="link" href="#portfolio">Open</a></span>, "pos"); }}><FlaskConical size={14} />Portfolio</button>
          <button className="btn" onClick={downloadDocs}><Download size={14} />Documents</button>
          <button className="btn btn-primary" onClick={() => setNoteOpen(true)}><FileText size={14} />Research note</button>
        </div>
      </div>

      <Passport f={f} />

      <div className="panel mt-3">
        <Tabs className="px-2" value={tab} onChange={setTab} tabs={[
          { id: "overview", label: "Overview" }, { id: "performance", label: "Performance" }, { id: "portfolio", label: "Portfolio" },
          { id: "fees", label: "Fees" }, { id: "risk", label: "Risk" }, { id: "eligibility", label: "Eligibility" },
          { id: "documents", label: <span>Documents <span className="num text-faint">{f.documents.length}</span></span> },
        ]} />
        <div className="p-4">
          {tab === "overview" && <OverviewTab f={f} />}
          {tab === "performance" && <PerformanceTab f={f} />}
          {tab === "portfolio" && <PortfolioTab f={f} />}
          {tab === "fees" && <FeesTab f={f} />}
          {tab === "risk" && <RiskTab f={f} />}
          {tab === "eligibility" && <EligibilityTab f={f} />}
          {tab === "documents" && <DocumentsTab f={f} />}
        </div>
      </div>

      <Dialog open={noteOpen} onClose={() => setNoteOpen(false)} title={`Research note · ${f.name}`} width={780}
        footer={<>
          <a className="btn" href="#analyst" onClick={() => sessionStorage.setItem("gi:analyst-fund", f.id)}><Bot size={14} />Ask the AI analyst</a>
          <button className="btn" onClick={() => { navigator.clipboard?.writeText(note).then(() => toast("Copied to clipboard", "pos"), () => toast("Clipboard unavailable", "warn")); }}>Copy</button>
          <button className="btn btn-primary" onClick={downloadNote}><Download size={14} />Download .md</button>
        </>}>
        <p className="text-xs text-mute mb-3">Built only from the dataset fields shown on this page. Every figure carries its source; nothing is estimated.</p>
        <pre className="whitespace-pre-wrap text-xs font-mono text-fg bg-bg rounded-md border border-line p-3 leading-relaxed">{note}</pre>
      </Dialog>
    </Page>
  );
}

function Passport({ f }: { f: Fund }) {
  const items: [string, ReactNode][] = [
    ["IFSCA category", f.category],
    ["Register entry", f.registerSr ? <a className="link num" href={META.registerUrl} target="_blank" rel="noreferrer noopener">#{f.registerSr}</a> : <NA />],
    ["Registration no.", <Val v={f.regNo} why="Registration number not printed in public documents." />],
    ["Structure", <Val v={f.structure} />],
    ["Sponsor group", <Val v={f.sponsor} />],
    ["Inception", <Val v={f.inception} />],
    ["Benchmark", <Val v={f.benchmark} />],
    ["Base currency", <Val v={f.currencyText} />],
    ["Minimum", <Val v={f.eligibility.minimum} />],
    ["Dealing", <Val v={f.eligibility.redemption} />],
    ["Lock-in", <Val v={f.eligibility.lockin} />],
    ["Website", safeUrl(f.website) ? <a className="link" href={f.website!} target="_blank" rel="noreferrer noopener">{host(f.website)}</a> : <NA />],
  ];
  return (
    <section className="panel mt-4">
      <div className="panel-h"><h2 className="panel-t flex items-center gap-2"><Landmark size={14} className="text-mute" />Fund passport</h2><span className="hidden sm:inline text-2xs text-faint">Identity and terms from the register and fund documents</span></div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-3 p-4 text-sm">
        {items.map(([k, v]) => (
          <div key={k} className="min-w-0"><dt className="label">{k}</dt><dd className="mt-0.5 text-fg break-words line-clamp-3" title={typeof v === "string" ? v : undefined}>{v}</dd></div>
        ))}
      </dl>
    </section>
  );
}

function OverviewTab({ f }: { f: Fund }) {
  const s = navSeries(f.id);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Fact label="NAV" value={isNA(f.nav.text) ? <NA /> : f.nav.text} status={f.nav.status} src={f.nav.source} date={f.nav.date} />
        <Fact label="AUM" value={isNA(f.aum.text) ? <NA /> : f.aum.text} status={f.aum.status} src={f.aum.source} date={f.aum.date} tip={f.aum.isMaster ? "Figure refers to the master fund or programme, not the GIFT vehicle." : undefined} />
        <Fact label="Expense ratio" value={isNA(f.fees.ter) ? <NA /> : f.fees.ter} status={f.fees.status} src={f.fees.source} />
        <Fact label="Minimum" value={f.eligibility.minUSD !== null ? fmtUsd(f.eligibility.minUSD) : <NA />} status={f.eligibility.status} src={f.eligibility.source} tip={f.eligibility.minimum ?? undefined} />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-4">
        <div>
          <h3 className="panel-t mb-2">Mandate</h3>
          <dl className="kv">
            <dt>Strategy</dt><dd><Val v={f.strategy} /></dd>
            <dt>Asset class</dt><dd><Val v={f.assetClass} /></dd>
            <dt>Geography</dt><dd><Val v={f.geography} /></dd>
            <dt>Structure</dt><dd><Val v={f.structure} /></dd>
            <dt>Benchmark</dt><dd><Val v={f.benchmark} /></dd>
            <dt>Track record</dt><dd>{s ? `${s.points.length} daily NAVs in the AMC archive since ${fmtDate(s.points[0][0])}` : f.perf.source ? `Reported returns to ${fmtDate(f.perf.asOf)} (secondary)` : !isNA(f.perfText.si) ? `${f.perfBasis ? `${f.perfBasis[0].toUpperCase()}${f.perfBasis.slice(1)} fund record only` : "Published record"}` : <NA why="No public performance for this fund." />}</dd>
          </dl>
          {f.quality.missing.length > 0 && (
            <div className="mt-4"><Callout tone="warn" title="Data gaps">Missing: {f.quality.missing.join(", ") || "none of the tracked fields"}.{f.dataGaps?.note && !/^\d{2}-\w{3}-\d{4}$/.test(f.dataGaps?.note) && !/sheet \w+/i.test(f.dataGaps?.note) && <> {f.dataGaps?.note}</>}</Callout></div>
          )}
        </div>
        <div>
          <h3 className="panel-t mb-2 flex items-center gap-1.5">Project 2 model scores<InfoTip content="Scores from the GIFT Intelligence scoring model (0–10) with the analyst's written rationale. These are judgements built on the data, not data." /></h3>
          {f.scores ? (
            <div className="flex flex-col gap-2">
              {Object.entries(f.scores).map(([k, v]) => {
                const rk = k.startsWith("fit") ? "fit" : k;
                return (
                  <Tip key={k} content={f.rationale?.[rk]} className="w-full">
                    <div className="grid grid-cols-[120px_1fr_40px] items-center gap-2 w-full text-sm">
                      <span className="text-mute">{CRIT[k] ?? k}</span>
                      <span className="h-1.5 rounded-full bg-line overflow-hidden"><span className="block h-full bg-accent" style={{ width: `${v * 10}%` }} /></span>
                      <span className="num text-right">{v.toFixed(1)}</span>
                    </div>
                  </Tip>
                );
              })}
              <p className="text-2xs text-faint mt-1">Hover a score for its rationale. Model output, clearly separated from fund data.</p>
            </div>
          ) : <p className="text-sm text-mute">This fund was not in the 30-fund scored shortlist, usually because key fees or returns are not public.</p>}
        </div>
      </div>
    </div>
  );
}

const RANGES = [{ id: "1M", d: 31 }, { id: "3M", d: 92 }, { id: "6M", d: 183 }, { id: "YTD", d: -1 }, { id: "ALL", d: 0 }] as const;
type RangeId = (typeof RANGES)[number]["id"];
function cut(pts: Pt[], r: RangeId): Pt[] {
  if (!pts.length || r === "ALL") return pts;
  const last = pts[pts.length - 1][0];
  const from = r === "YTD" ? `${last.slice(0, 4)}-01-01` : new Date(Date.parse(last) - RANGES.find((x) => x.id === r)!.d * 864e5).toISOString().slice(0, 10);
  const i = pts.findIndex((p) => p[0] >= from);
  return pts.slice(Math.max(0, i - 1));
}

function PerformanceTab({ f }: { f: Fund }) {
  const s = navSeries(f.id);
  const [range, setRange] = useState<RangeId>("ALL");
  const [ccy, setCcy] = useState<"USD" | "INR">("USD");
  const [bench, setBench] = useState(false);
  const pts = useMemo(() => {
    if (!s) return [];
    const base = ccy === "INR" ? toInr(s.points, fxOn) : s.points;
    return cut(base, range);
  }, [s, range, ccy]);
  const spxApplicable = f.id === "ppsp";
  const benchPts = useMemo(() => {
    if (!bench || !pts.length) return [];
    const from = pts[0][0].slice(0, 7), first = pts[0][1];
    const months = DATA.spx.filter(([m]) => m >= from);
    if (!months.length) return [];
    const b0 = months[0][1];
    return months.map(([m, v]) => [`${m}-15`, (v / b0) * first] as Pt);
  }, [bench, pts]);
  const reported: [string, number | null][] = [["1W", f.perf.r1w], ["1M", f.perf.r1m], ["3M", f.perf.r3m], ["6M", f.perf.r6m], ["YTD", f.perf.ytd], ["1Y", f.perf.r1y], ["Since inception", f.perf.rsi]];
  return (
    <div className="flex flex-col gap-5">
      {s ? (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="panel-t">NAV history · {s.cls} class</h3>
              <div className="text-xs text-mute">{s.points.length} daily subscription NAVs from the AMC NAV archive · <SourceLink src={s.source} label={host(firstUrl(s.source))} /></div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {spxApplicable && <button className={cx("btn btn-sm", bench && "border-accent/60")} onClick={() => setBench(!bench)} aria-pressed={bench}>S&P 500 overlay</button>}
              <Segmented value={ccy} onChange={setCcy} options={[{ id: "USD", label: "USD" }, { id: "INR", label: "INR" }]} />
              <Segmented value={range} onChange={setRange} options={RANGES.map((r) => ({ id: r.id, label: r.id }))} />
            </div>
          </div>
          <TimeChart series={[{ key: "nav", name: `NAV (${ccy})`, points: pts }, ...(benchPts.length ? [{ key: "spx", name: "S&P 500 price (monthly avg, rebased)", points: benchPts, color: SERIES[2], dashed: true }] : [])]} fmt={(v) => (ccy === "INR" ? `₹${v.toFixed(0)}` : v.toFixed(2))} height={280} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <Legend items={[{ name: `NAV (${ccy})`, color: SERIES[0] }, ...(benchPts.length ? [{ name: "S&P 500 price index", color: SERIES[2], dashed: true, note: "monthly average, excludes dividends; indicative" }] : [])]} />
            <span className="text-2xs text-faint">{ccy === "INR" ? `Converted at each day's USD/INR (Federal Reserve H.10, latest ${fmtDate(META.fxSource.latest)}); days without a fixing use the prior fixing.` : `Period return ${fmtPct(totalReturn(pts))}`}</span>
          </div>
          {f.id === "ppnd" && <p className="text-2xs text-faint mt-1">No Nasdaq-100 index series is bundled, so no benchmark overlay is offered.</p>}
          {f.id === "ppif" && <Callout tone="warn">Only {s.points.length} daily NAVs were transcribed for this fund, so returns and risk statistics are not computed.</Callout>}
        </div>
      ) : (
        <Callout tone="info" title="No NAV series">No daily NAV history has been collected for this fund. {f.nav.value !== null ? `The latest observed NAV is ${f.nav.text} on ${fmtDate(f.nav.date)}.` : "No NAV is published."} Charts are not drawn from single observations.</Callout>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div>
          <h3 className="panel-t mb-1">Reported trailing returns</h3>
          <p className="text-xs text-mute mb-2">{f.perf.source ? `${f.perf.shareClass} class, as of ${fmtDate(f.perf.asOf)}. Source: ${f.perf.source}.` : "No aggregator returns for this fund."}</p>
          <table className="dt"><thead><tr><th>Period</th><th className="text-right">Return (USD)</th></tr></thead>
            <tbody>{reported.map(([k, v]) => <tr key={k}><td>{k}</td><td className={cx("num text-right", tone(v))}>{v === null ? <NA why={k === "1Y" ? "Fund is younger than one year or no figure published." : undefined} /> : fmtPct(v)}</td></tr>)}</tbody>
          </table>
          {(f.perf.vol1y !== null || f.perf.volsi !== null) && <p className="text-xs text-mute mt-2">Volatility: {f.perf.vol1y !== null ? `${f.perf.vol1y}% (1Y)` : ""} {f.perf.volsi !== null ? `${f.perf.volsi}% (since inception)` : ""}</p>}
        </div>
        <div>
          <h3 className="panel-t mb-1">Published track record</h3>
          <p className="text-xs text-mute mb-2">{f.perfBasis === "master" ? "Master fund returns in USD: not the GIFT feeder's own record." : f.perfBasis === "underlying" ? "Underlying fund returns: not the GIFT feeder's own record." : "As printed in fund documents."}</p>
          <table className="dt"><thead><tr><th>Period</th><th className="text-right">Value</th></tr></thead>
            <tbody>
              {[["1Y", f.perfText.r1], ["3Y", f.perfText.r3], ["5Y", f.perfText.r5], ["Since inception", f.perfText.si], ["As of", f.perfText.asOf]].map(([k, v]) => (
                <tr key={k}><td>{k}</td><td className="text-right text-sm"><Val v={v} /></td></tr>
              ))}
            </tbody>
          </table>
          {!isNA(f.perfText.note) && <p className="text-2xs text-faint mt-2 break-words">{f.perfText.note?.replace(/^\|\s*/, "")}</p>}
        </div>
      </div>

      {s && s.points.length >= MIN_OBS && <RollingAndMonthly pts={s.points} />}
    </div>
  );
}

function RollingAndMonthly({ pts }: { pts: Pt[] }) {
  const roll = rolling(pts, 21);
  const mon = monthly(pts);
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
      <div>
        <h3 className="panel-t mb-1">Rolling 1-month return</h3>
        <p className="text-xs text-mute mb-2">21 trading-day window. Annual and multi-year rolling windows need a longer record.</p>
        <TimeChart series={[{ key: "r", name: "21-day return", points: roll }]} fmt={(v) => `${v.toFixed(1)}%`} zero area height={200} />
      </div>
      <div>
        <h3 className="panel-t mb-1">Monthly returns</h3>
        <p className="text-xs text-mute mb-2">Calendar months. Shaded bars are partial months. No full calendar year exists yet, so annual returns are N/A.</p>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={mon} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="month" axisLine={false} tickLine={false} tickFormatter={(m) => tickDate(m)} />
            <YAxis width={44} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
            <Tooltip cursor={{ fill: "rgb(var(--hover))" }} content={<ChartTip fmt={(v) => fmtPct(v)} labelFmt={(l) => fmtDate(l)} />} />
            <Bar dataKey="ret" name="Return" isAnimationActive={false} maxBarSize={22}>
              {mon.map((m) => <Cell key={m.month} fill={m.ret >= 0 ? "rgb(var(--pos))" : "rgb(var(--neg))"} fillOpacity={m.partial ? 0.4 : 0.9} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function WeightBars({ items }: { items: { name: string; pct: number }[] }) {
  const max = Math.max(...items.map((i) => i.pct));
  return (
    <div className="flex flex-col gap-1.5">
      {items.map((i) => (
        <div key={i.name} className="grid grid-cols-[minmax(0,1fr)_120px_52px] items-center gap-2 text-sm">
          <span className="truncate" title={i.name}>{i.name}</span>
          <span className="h-1.5 rounded-full bg-line overflow-hidden"><span className="block h-full bg-accent/80" style={{ width: `${(i.pct / max) * 100}%` }} /></span>
          <span className="num text-right">{i.pct.toFixed(2)}%</span>
        </div>
      ))}
    </div>
  );
}

function PortfolioTab({ f }: { f: Fund }) {
  const top = parseWeights(f.holdings.top);
  const sector = parseWeights(f.holdings.sector);
  const alloc = parseWeights(f.holdings.allocation);
  const none = !f.holdings.top && !f.holdings.sector && !f.holdings.allocation;
  return (
    <div className="flex flex-col gap-5">
      <div className="text-xs text-mute">Source: <SourceLink src={f.holdings.source} /></div>
      {none && <Callout tone="info" title="Portfolio not disclosed">No holdings, allocation or sector data is published for this fund. Private placements usually report to investors only.</Callout>}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {f.holdings.top && (
          <div>
            <h3 className="panel-t mb-2">Top holdings</h3>
            {top.length >= 3 ? <WeightBars items={top} /> : <p className="text-sm">{f.holdings.top}</p>}
            {top.length >= 3 && /\(([^)]*holdings[^)]*)\)/.test(f.holdings.top) && <p className="text-2xs text-faint mt-2">{f.holdings.top.match(/\(([^)]*holdings[^)]*)\)/)?.[1]}</p>}
          </div>
        )}
        {f.holdings.sector && (
          <div>
            <h3 className="panel-t mb-2">Sector allocation</h3>
            {sector.length >= 3 ? <WeightBars items={sector} /> : <p className="text-sm">{f.holdings.sector}</p>}
          </div>
        )}
        {f.holdings.allocation && (
          <div>
            <h3 className="panel-t mb-2">Asset / fund allocation</h3>
            {alloc.length >= 2 ? <WeightBars items={alloc} /> : <p className="text-sm">{f.holdings.allocation}</p>}
            {alloc.length >= 2 && <p className="text-2xs text-faint mt-2">{f.holdings.allocation}</p>}
          </div>
        )}
        <div>
          <h3 className="panel-t mb-2">Exposure</h3>
          <dl className="kv"><dt>Geography</dt><dd><Val v={f.holdings.geography ?? f.geography} /></dd><dt>Concentration / leverage</dt><dd><Val v={f.holdings.concentration} /></dd></dl>
        </div>
      </div>
    </div>
  );
}

function FeesTab({ f }: { f: Fund }) {
  const [amt, setAmt] = useState(100000);
  const ter = f.fees.terAllIn;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-5">
      <div>
        <div className="flex items-center justify-between mb-2"><h3 className="panel-t">Fee terms</h3><VBadge v={f.fees.status} /></div>
        <dl className="kv">
          <dt>Total expense ratio</dt><dd><Val v={f.fees.ter} /></dd>
          <dt>Management fee</dt><dd><Val v={f.fees.mgmt} /></dd>
          <dt>Performance fee</dt><dd><Val v={f.fees.perf} /></dd>
          <dt>Hurdle</dt><dd><Val v={f.fees.hurdle} /></dd>
          <dt>High-water mark</dt><dd><Val v={f.fees.hwm} /></dd>
          <dt>Exit load</dt><dd><Val v={f.eligibility.exit} /></dd>
          <dt>Source</dt><dd><SourceLink src={f.fees.source} /></dd>
        </dl>
      </div>
      <div>
        <h3 className="panel-t mb-2 flex items-center gap-1.5">Annual cost illustration<InfoTip content="Simple arithmetic: amount × the all-in cost estimate. Excludes exit loads, taxes and FX spreads." /></h3>
        {ter === null ? (
          <Callout tone="info">No all-in cost estimate exists for this fund because the expense ratio is not public or not stated as a single figure.</Callout>
        ) : (
          <div className="rounded-md border border-line p-3">
            <label className="label">Investment (USD)</label>
            <input type="number" min={0} step={1000} className="input mt-1.5 num" value={amt} onChange={(e) => setAmt(Math.max(0, +e.target.value))} />
            <div className="grid grid-cols-2 gap-3 mt-3">
              <Stat label="All-in cost" value={`${ter.toFixed(2)}%`} sub="model estimate" />
              <Stat label="Per year" value={fmtUsd((amt * ter) / 100)} sub={`${fmtUsd((amt * ter * 5) / 100)} over 5 years, flat`} />
            </div>
            <p className="text-2xs text-faint mt-3">Basis: {f.fees.terBasis}. This combines disclosed fees with an estimate of underlying costs and is labelled as an estimate everywhere it appears.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function RiskTab({ f }: { f: Fund }) {
  const rf = useStore((s) => s.settings.riskFree);
  const s = navSeries(f.id);
  const ok = hasRiskSeries(f.id) && s;
  const pts = ok ? s.points : [];
  const dd = ok ? maxDrawdown(pts) : null;
  const fxStart = f.inceptionDate ? fxOn(f.inceptionDate) : null;
  const fxEnd = DATA.fx[DATA.fx.length - 1];
  const inrMove = fxStart && fxEnd ? (fxEnd[1] / fxStart - 1) * 100 : null;
  return (
    <div className="flex flex-col gap-5">
      {ok ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="panel p-3"><Stat label="Volatility (ann.)" value={`${annualVol(pts)?.toFixed(2)}%`} sub={`${pts.length - 1} daily returns`} /></div>
            <div className="panel p-3"><Stat label="Sharpe" value={fmtNum(sharpe(pts, rf))} sub={`risk-free ${rf}%`} tip="Annualised from daily returns. Change the risk-free rate in Settings. Based on under one year of data: treat as descriptive." /></div>
            <div className="panel p-3"><Stat label="Sortino" value={fmtNum(sortino(pts, rf))} sub="downside deviation" /></div>
            <div className="panel p-3"><Stat label="Max drawdown" value={dd ? fmtPct(dd.dd) : "N/A"} sub={dd ? `${fmtDate(dd.peak)} → ${fmtDate(dd.trough)}` : ""} /></div>
            <div className="panel p-3"><Stat label="Period" value={`${Math.round((Date.parse(pts[pts.length - 1][0]) - Date.parse(pts[0][0])) / 864e5)}d`} sub={`${fmtDate(pts[0][0])} to ${fmtDate(pts[pts.length - 1][0])}`} /></div>
          </div>
          <div>
            <h3 className="panel-t mb-2">Drawdown from running peak</h3>
            <TimeChart series={[{ key: "dd", name: "Drawdown", points: drawdownSeries(pts), color: "rgb(var(--neg))" }]} fmt={(v) => `${v.toFixed(1)}%`} area height={200} />
          </div>
        </>
      ) : (
        <Callout tone="info" title="Return-based risk statistics not computed">
          Sharpe, Sortino and drawdown need at least {MIN_OBS} daily NAVs. {s ? `Only ${s.points.length} are available.` : "No NAV series has been collected for this fund."}
          {(f.perf.vol1y !== null || f.perf.volsi !== null) && <> The aggregator reports volatility of {f.perf.vol1y ?? f.perf.volsi}% ({f.perf.vol1y !== null ? "1Y" : "since inception"}).</>}
        </Callout>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div>
          <h3 className="panel-t mb-2">Liquidity risk</h3>
          <dl className="kv">
            <dt>Liquidity class</dt><dd><Val v={f.liquidity} /></dd>
            <dt>Subscription</dt><dd><Val v={f.eligibility.subscription} /></dd>
            <dt>Redemption</dt><dd><Val v={f.eligibility.redemption} /></dd>
            <dt>Lock-in</dt><dd><Val v={f.eligibility.lockin} /></dd>
            <dt>Exit load</dt><dd><Val v={f.eligibility.exit} /></dd>
          </dl>
        </div>
        <div>
          <h3 className="panel-t mb-2">Currency risk</h3>
          <dl className="kv">
            <dt>Fund currency</dt><dd><Val v={f.currencyText} /></dd>
            <dt>For an INR investor</dt><dd>{f.currency === "USD" ? "Returns in INR = USD return plus the change in USD/INR. No currency hedge is disclosed." : <NA />}</dd>
            <dt>USD/INR since inception</dt><dd>{inrMove !== null && f.inceptionDate ? <span><span className={cx("num", tone(inrMove))}>{fmtPct(inrMove)}</span> <span className="text-xs text-mute">({fxStart?.toFixed(2)} on {fmtDate(f.inceptionDate)} → {fxEnd[1].toFixed(2)} on {fmtDate(fxEnd[0])}, Federal Reserve H.10)</span></span> : <NA why="Inception date not public, so the FX move cannot be measured." />}</dd>
          </dl>
        </div>
      </div>
    </div>
  );
}

function EligibilityTab({ f }: { f: Fund }) {
  const rules = DATA.taxRules.filter((r) => /LRS|resident|TCS|minimum|accredited/i.test(r.Topic + r.Rule)).slice(0, 5);
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
      <div>
        <div className="flex items-center justify-between mb-2"><h3 className="panel-t">Who can invest</h3><VBadge v={f.eligibility.status} /></div>
        <dl className="kv">
          <dt>Offer type</dt><dd>{f.retail ? "Retail scheme (public offer)" : "Restricted scheme (private placement)"}</dd>
          <dt>Eligible investors</dt><dd><Val v={f.eligibility.investors} /></dd>
          <dt>Resident Indians</dt><dd>{f.residentAccess === "yes" ? <span className="text-pos">Yes, via LRS</span> : f.residentAccess === "no" ? <span className="text-neg">Not eligible</span> : <NA why="Public documents do not say whether resident Indians may invest." />}</dd>
          <dt>Accredited requirement</dt><dd><Val v={f.eligibility.accredited} /></dd>
          <dt>Minimum</dt><dd><Val v={f.eligibility.minimum} /></dd>
          <dt>Lock-in</dt><dd><Val v={f.eligibility.lockin} /></dd>
          <dt>Source</dt><dd><SourceLink src={f.eligibility.source} /></dd>
        </dl>
      </div>
      <div>
        <h3 className="panel-t mb-2">Tax and regulation</h3>
        <dl className="kv">
          <dt>Framework</dt><dd><Val v={f.tax.framework} /></dd>
          <dt>Fund-level tax</dt><dd><Val v={f.tax.note} /></dd>
        </dl>
        <h4 className="label mt-4 mb-2">Rules that apply across GIFT funds</h4>
        <div className="flex flex-col gap-2">
          {rules.map((r) => (
            <div key={r.Topic} className="rounded-md border border-line p-2.5 text-sm">
              <div className="font-medium">{r.Topic}</div>
              <div className="text-mute text-xs mt-0.5">{r.Rule}</div>
              <div className="text-2xs text-faint mt-1">Applies to: {r["Applies to"]} · Source: {r.Source}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function DocumentsTab({ f }: { f: Fund }) {
  const docs = docsForFund(f.id);
  const [open, setOpen] = useState<string | null>(docs[0]?.id ?? null);
  if (!docs.length) return <Empty icon={<FileText size={22} />} title="No documents recorded" />;
  return (
    <div className="flex flex-col">
      <p className="text-xs text-mute mb-3">Links open the original document at its source. Page numbers were not recorded when the documents were read, so citations point to the document as a whole.</p>
      {docs.map((d) => {
        const u = safeUrl(d.url);
        const isOpen = open === d.id;
        return (
          <div key={d.id} className="border-b border-line/70">
            <button className="w-full flex items-center gap-3 py-2.5 text-left hover:bg-hover/40 px-1" onClick={() => setOpen(isOpen ? null : d.id)} aria-expanded={isOpen}>
              {isOpen ? <ChevronDown size={14} className="text-mute" /> : <ChevronRight size={14} className="text-mute" />}
              <span className="num text-2xs text-faint w-10">{d.id}</span>
              <span className="flex-1 min-w-0 truncate text-sm">{d.title}</span>
              <span className="hidden sm:inline text-xs text-mute w-36 truncate">{d.type}</span>
              <VBadge v={d.verification} compact />
            </button>
            {isOpen && (
              <div className="pl-12 pr-2 pb-3 grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3">
                <dl className="kv text-xs">
                  <dt>Source</dt><dd>{u ? <a className="link break-all" href={u} target="_blank" rel="noreferrer noopener">{u}</a> : "No URL recorded (document named in research notes)"}</dd>
                  <dt>Type</dt><dd>{d.type} · {d.sourceKind === "primary" ? "primary (manager)" : d.sourceKind}</dd>
                  <dt>Published</dt><dd>{d.published ? fmtDate(d.published) : "Not recorded"}</dd>
                  <dt>Retrieved</dt><dd>{fmtDate(d.retrieved)}</dd>
                  <dt>Page</dt><dd>Not recorded</dd>
                  {d.usedFor && <><dt>Used for</dt><dd>{d.usedFor}</dd></>}
                </dl>
                {u && <a className="btn btn-sm self-start" href={u} target="_blank" rel="noreferrer noopener"><ExternalLink size={12} />Open {host(u)}</a>}
              </div>
            )}
          </div>
        );
      })}
      <div className="mt-3 flex items-center gap-2 text-xs text-mute"><Globe size={12} />All {docs.length} documents also appear in <a className="link" href="#sources">Sources & Documents</a>.</div>
    </div>
  );
}

