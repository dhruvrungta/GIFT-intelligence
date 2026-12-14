import { useMemo, useState } from "react";
import { AlertTriangle, Download, Equal, Percent, Trash2 } from "lucide-react";
import { FUND_BY_ID, hasRiskSeries, navSeries, REGION_LABEL } from "../lib/data";
import { fmtDate, fmtPct, fmtUsd, tone } from "../lib/format";
import { annualVol, correlation, drawdownSeries, maxDrawdown, portfolioSeries, totalReturn } from "../lib/metrics";
import { saveFile, toCsv } from "../lib/platform";
import { actions, useStore } from "../lib/store";
import type { Fund } from "../lib/types";
import { Page, PageHeader } from "../components/page";
import { BarList, SERIES, TimeChart } from "../components/charts";
import { CatChip, FundLink } from "../components/fund";
import { Callout, cx, Empty, InfoTip, Panel, Stat, useToast } from "../components/ui";
import { FundPicker } from "./Compare";

function groupWeights(hs: { f: Fund; w: number }[], key: (f: Fund) => string[] | string) {
  const m = new Map<string, number>();
  hs.forEach(({ f, w }) => {
    const ks = key(f);
    const arr = Array.isArray(ks) ? ks : [ks];
    arr.forEach((k) => m.set(k, (m.get(k) ?? 0) + w / arr.length));
  });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: k, value: v }));
}

const SECTOR_RE = /([A-Za-z&][A-Za-z &/.-]*?)\s+(\d{1,2}(?:\.\d+)?)%/g;
function sectors(f: Fund): { name: string; pct: number }[] {
  if (!f.holdings.sector) return [];
  const out: { name: string; pct: number }[] = [];
  let m;
  while ((m = SECTOR_RE.exec(f.holdings.sector))) out.push({ name: m[1].trim(), pct: +m[2] });
  SECTOR_RE.lastIndex = 0;
  return out;
}

const liqBucket = (f: Fund) => {
  const t = `${f.liquidity ?? ""} ${f.eligibility.redemption ?? ""} ${f.eligibility.lockin ?? ""}`.toLowerCase();
  if (/closed|fund term|capital call|none until/.test(t)) return "Closed-ended (distributions only)";
  if (/\d+\s*-?\s*(year|yr|month)/.test(f.eligibility.lockin ?? "")) return "Lock-in applies";
  if (/daily/.test(t)) return "Daily dealing";
  if (/weekly|monthly|quarter/.test(t)) return "Periodic dealing";
  if (/open-ended|open ended/.test(t)) return "Open-ended, frequency not stated";
  return "Not disclosed";
};

const DEFAULT_SHOCKS = { usd: -10, equity: -30, privateMk: -20, rates: -8, credit: -12 };

export default function Portfolio() {
  const holdings = useStore((s) => s.portfolio);
  const toast = useToast();
  const [shocks, setShocks] = useState(DEFAULT_SHOCKS);
  const hs = holdings.map((h) => ({ f: FUND_BY_ID[h.id], w: h.weight })).filter((x) => x.f);
  const total = hs.reduce((s, h) => s + h.w, 0);
  const ok = Math.abs(total - 100) < 0.05;
  const norm = hs.map((h) => ({ ...h, w: total > 0 ? (h.w / total) * 100 : 0 }));

  const equal = () => actions.setPortfolio(holdings.map((h, i) => ({ ...h, weight: +(100 / holdings.length).toFixed(2) + (i === 0 ? +(100 - +(100 / holdings.length).toFixed(2) * holdings.length).toFixed(2) : 0) })));
  const normalise = () => total > 0 && actions.setPortfolio(holdings.map((h) => ({ ...h, weight: +((h.weight / total) * 100).toFixed(2) })));

  const byAsset = groupWeights(norm, (f) => f.assetBucket);
  const byGeo = groupWeights(norm, (f) => f.regions.map((r) => REGION_LABEL[r] ?? r));
  const byCcy = groupWeights(norm, (f) => f.currency ?? "Not disclosed");
  const byMgr = groupWeights(norm, (f) => f.fme ?? "Not disclosed");
  const byLiq = groupWeights(norm, liqBucket);
  const sectorCover = norm.filter((h) => sectors(h.f).length >= 3);
  const sectorWeight = sectorCover.reduce((s, h) => s + h.w, 0);
  const bySector = useMemo(() => {
    const m = new Map<string, number>();
    sectorCover.forEach(({ f, w }) => sectors(f).forEach((s) => m.set(s.name, (m.get(s.name) ?? 0) + (s.pct * w) / 100)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => ({ key: k, label: k, value: v }));
  }, [sectorCover.map((h) => h.f.id + h.w).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const hhi = norm.reduce((s, h) => s + (h.w / 100) ** 2, 0);
  const largest = [...norm].sort((a, b) => b.w - a.w)[0];

  const withSeries = norm.filter((h) => hasRiskSeries(h.f.id) && h.w > 0);
  const seriesWeight = withSeries.reduce((s, h) => s + h.w, 0);
  const port = useMemo(() => (withSeries.length ? portfolioSeries(withSeries.map((h) => navSeries(h.f.id)!.points), withSeries.map((h) => h.w)) : []),
    [withSeries.map((h) => h.f.id + h.w).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const fullCoverage = withSeries.length > 0 && Math.abs(seriesWeight - 100) < 0.05;

  // scenarios: user-set illustrative shocks applied to real weights and real classifications
  const usdW = norm.filter((h) => h.f.currency === "USD").reduce((s, h) => s + h.w, 0);
  const eqW = norm.filter((h) => h.f.assetBucket === "Listed equity" || h.f.assetBucket === "Multi-asset").reduce((s, h) => s + h.w * (h.f.assetBucket === "Multi-asset" ? 0.5 : 1), 0);
  const pmW = norm.filter((h) => h.f.assetBucket === "Private equity" || h.f.assetBucket === "Venture capital").reduce((s, h) => s + h.w, 0);
  const crW = norm.filter((h) => h.f.assetBucket === "Credit / debt" || h.f.assetBucket === "Multi-asset").reduce((s, h) => s + h.w * (h.f.assetBucket === "Multi-asset" ? 0.5 : 1), 0);
  const unknownW = norm.filter((h) => ["Not disclosed", "Hedge fund / quant", "Commodity"].includes(h.f.assetBucket)).reduce((s, h) => s + h.w, 0);
  const lockedW = norm.filter((h) => /Closed|Lock-in/.test(liqBucket(h.f))).reduce((s, h) => s + h.w, 0);
  const dailyW = norm.filter((h) => liqBucket(h.f) === "Daily dealing").reduce((s, h) => s + h.w, 0);
  const scen = [
    { k: "usd" as const, name: "USD depreciation vs INR", basis: `Applies to ${usdW.toFixed(1)}% in USD-denominated funds (value in INR)`, impact: (usdW * shocks.usd) / 100 },
    { k: "equity" as const, name: "Listed equity crash", basis: `Applies to ${eqW.toFixed(1)}% listed-equity exposure (multi-asset counted at 50%)`, impact: (eqW * shocks.equity) / 100 },
    { k: "privateMk" as const, name: "Private-market markdown", basis: `Applies to ${pmW.toFixed(1)}% in PE / VC funds`, impact: (pmW * shocks.privateMk) / 100 },
    { k: "rates" as const, name: "Rising rates (+200 bp)", basis: `Applies to ${crW.toFixed(1)}% credit / debt exposure. Durations are not disclosed, so the price shock is your assumption`, impact: (crW * shocks.rates) / 100 },
    { k: "credit" as const, name: "Credit deterioration", basis: `Applies to ${crW.toFixed(1)}% credit / debt exposure`, impact: (crW * shocks.credit) / 100 },
  ];

  const exportCsv = async () => {
    const rows: (string | number | null)[][] = [["Fund", "Weight %", "Category", "Asset class", "Geography", "Currency", "Liquidity bucket", "Minimum USD"]];
    norm.forEach((h) => rows.push([h.f.name, h.w.toFixed(2), h.f.categoryShort, h.f.assetBucket, h.f.regions.join("; "), h.f.currency, liqBucket(h.f), h.f.eligibility.minUSD]));
    rows.push([]);
    rows.push(["Scenario (illustrative assumption)", "Shock %", "Portfolio impact %", "Basis"]);
    scen.forEach((s) => rows.push([s.name, shocks[s.k], s.impact.toFixed(2), s.basis]));
    const r = await saveFile("gift-portfolio.csv", toCsv(rows), "text/csv");
    toast(r === "declined" ? "Download cancelled" : "Portfolio exported", r === "declined" ? "warn" : "pos");
  };

  return (
    <Page>
      <PageHeader title="Portfolio Lab" sub="Build a model allocation from researched funds. Analytics use only disclosed data; anything that cannot be computed is listed with the reason."
        actions={<>
          <FundPicker exclude={holdings.map((h) => h.id)} onPick={(id) => actions.addHolding(id)} label="Add fund" />
          <button className="btn" disabled={!hs.length} onClick={exportCsv}><Download size={14} />Export</button>
        </>} />

      {!hs.length ? (
        <div className="panel">
          <Empty title="No funds in the portfolio" action={<div className="flex gap-2 justify-center">
            <button className="btn" onClick={() => actions.setPortfolio([{ id: "ppsp", weight: 50 }, { id: "ppnd", weight: 20 }, { id: "bbus", weight: 15 }, { id: "dsp", weight: 15 }])}>Load example (US core + satellites)</button>
            <a className="btn" href="#universe">Browse universe</a></div>}>
            Add funds with the button above, from a fund profile, or by selecting rows in the Fund Universe.
          </Empty>
        </div>
      ) : (
        <>
          <Panel title="Holdings" bodyClass="p-0"
            actions={<>
              <span className={cx("chip num", ok ? "text-pos border-pos/30" : "text-warn border-warn/40")}>Total {total.toFixed(2)}%</span>
              <button className="btn btn-sm" onClick={equal}><Equal size={12} />Equal weight</button>
              <button className="btn btn-sm" onClick={normalise} disabled={total === 0 || ok}><Percent size={12} />Rebalance to 100%</button>
              <button className="btn btn-sm btn-ghost" onClick={() => actions.setPortfolio([])}>Clear</button>
            </>}>
            {!ok && <div className="px-4 pt-3"><Callout tone="warn">Weights sum to {total.toFixed(2)}%. Analytics below are computed on weights rescaled to 100%. Use Rebalance to fix the inputs.</Callout></div>}
            <div className="overflow-x-auto">
              <table className="dt min-w-[720px]">
                <thead><tr><th>Fund</th><th>Category</th><th>Liquidity</th><th className="w-[300px]">Weight</th><th className="text-right">Minimum</th><th /></tr></thead>
                <tbody>
                  {hs.map(({ f, w }) => (
                    <tr key={f.id}>
                      <td><FundLink id={f.id} className="block truncate max-w-[280px]" /></td>
                      <td><CatChip cat={f.categoryShort} /></td>
                      <td className="text-xs text-mute">{liqBucket(f)}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <input type="range" min={0} max={100} step={0.5} value={w} onChange={(e) => actions.setWeight(f.id, +e.target.value)} className="flex-1 accent-[rgb(var(--accent))]" aria-label={`Weight of ${f.name}`} />
                          <input type="number" min={0} max={100} step={0.5} value={w} onChange={(e) => actions.setWeight(f.id, Math.max(0, Math.min(100, +e.target.value)))} className="input h-7 w-20 num text-right" aria-label={`Weight of ${f.name} in percent`} />
                        </div>
                      </td>
                      <td className="num text-right">{f.eligibility.minUSD !== null ? fmtUsd(f.eligibility.minUSD) : <span className="text-faint">N/A</span>}</td>
                      <td className="w-10"><button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${f.name}`} onClick={() => actions.removeHolding(f.id)}><Trash2 size={13} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
            <div className="panel p-4"><Stat label="Funds" value={String(hs.length)} sub={`${byMgr.length} managers`} /></div>
            <div className="panel p-4"><Stat label="Largest position" value={largest ? `${largest.w.toFixed(1)}%` : "N/A"} sub={largest?.f.name} /></div>
            <div className="panel p-4"><Stat label="Effective no. of funds" value={hhi ? (1 / hhi).toFixed(1) : "N/A"} sub={`HHI ${hhi.toFixed(3)}`} tip="1 / sum of squared weights. Equals the number of funds when weights are equal." /></div>
            <div className="panel p-4"><Stat label="Daily liquidity" value={`${dailyW.toFixed(1)}%`} sub={`${lockedW.toFixed(1)}% locked or closed-ended`} /></div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 mt-3">
            <Panel title="Asset class" bodyClass="p-3"><BarList rows={byAsset} fmt={(v) => `${v.toFixed(1)}%`} /></Panel>
            <Panel title="Geography" sub="stated mandate" bodyClass="p-3"><BarList rows={byGeo} fmt={(v) => `${v.toFixed(1)}%`} /><p className="text-2xs text-faint mt-2 px-1.5">Multi-region funds are split equally across their regions.</p></Panel>
            <Panel title="Currency" bodyClass="p-3"><BarList rows={byCcy} fmt={(v) => `${v.toFixed(1)}%`} /><p className="text-2xs text-faint mt-2 px-1.5">Share class currency. Underlying currency exposure is not disclosed.</p></Panel>
            <Panel title="Sector" sub="look-through" bodyClass="p-3">
              {bySector.length ? <><BarList rows={bySector} fmt={(v) => `${v.toFixed(1)}%`} /><p className="text-2xs text-faint mt-2 px-1.5">Covers {sectorWeight.toFixed(1)}% of the portfolio (funds that publish sector weights). Shown as % of total portfolio.</p></>
                : <Callout tone="info">None of these funds publishes sector weights.</Callout>}
            </Panel>
            <Panel title="Liquidity" sub="from dealing terms" bodyClass="p-3"><BarList rows={byLiq} fmt={(v) => `${v.toFixed(1)}%`} /></Panel>
            <Panel title="Manager concentration" bodyClass="p-3"><BarList rows={byMgr} fmt={(v) => `${v.toFixed(1)}%`} /></Panel>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-3 mt-3">
            <Panel title="Historical performance" sub={withSeries.length ? `${fullCoverage ? "Full portfolio" : `${seriesWeight.toFixed(1)}% of weight with NAV series, rescaled`}` : undefined}>
              {port.length > 20 ? (
                <>
                  {!fullCoverage && <div className="mb-3"><Callout tone="warn">Only {withSeries.map((h) => h.f.name).join(", ")} {withSeries.length > 1 ? "have" : "has"} a daily NAV series. This line shows that sub-portfolio, not the whole portfolio.</Callout></div>}
                  <div className="grid grid-cols-3 gap-3 mb-3">
                    <Stat label="Return" value={fmtPct(totalReturn(port))} sub={`${fmtDate(port[0][0])} → ${fmtDate(port[port.length - 1][0])}`} />
                    <Stat label="Volatility (ann.)" value={`${annualVol(port)?.toFixed(2) ?? "N/A"}%`} sub="daily rebalanced" />
                    <Stat label="Max drawdown" value={fmtPct(maxDrawdown(port)?.dd)} />
                  </div>
                  <TimeChart series={[{ key: "p", name: "Portfolio (rebased 100)", points: port }]} fmt={(v) => v.toFixed(1)} height={200} />
                  <div className="label mt-3 mb-1">Drawdown</div>
                  <TimeChart series={[{ key: "dd", name: "Drawdown", points: drawdownSeries(port), color: "rgb(var(--neg))" }]} fmt={(v) => `${v.toFixed(1)}%`} area height={120} />
                </>
              ) : (
                <Callout tone="info" title="Not computed">Historical performance needs daily NAV series. {withSeries.length ? "The funds with series do not overlap for long enough." : "None of these funds has one in the dataset; only the PPFAS S&P 500 and Nasdaq 100 funds do."}</Callout>
              )}
            </Panel>
            <Panel title="Correlation" sub="daily returns, common dates">
              {withSeries.length >= 2 ? (
                <table className="dt">
                  <thead><tr><th /> {withSeries.map((h, i) => <th key={h.f.id} className="text-right"><span style={{ color: SERIES[i] }}>F{i + 1}</span></th>)}</tr></thead>
                  <tbody>
                    {withSeries.map((a, i) => (
                      <tr key={a.f.id}>
                        <td className="text-xs"><span style={{ color: SERIES[i] }}>F{i + 1}</span> {a.f.name}</td>
                        {withSeries.map((b) => {
                          const c = a.f.id === b.f.id ? { rho: 1, n: 0 } : correlation(navSeries(a.f.id)!.points, navSeries(b.f.id)!.points);
                          return <td key={b.f.id} className="num text-right" style={{ background: c ? `rgb(var(--accent) / ${Math.abs(c.rho) * 0.35})` : undefined }}>{c ? c.rho.toFixed(2) : "N/A"}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <Callout tone="info">Needs at least two funds with daily NAV series.</Callout>}
            </Panel>
          </div>

          <Panel className="mt-3" title="Scenario analysis" sub="Illustrative assumptions applied to real weights and classifications"
            actions={<button className="btn btn-sm btn-ghost" onClick={() => setShocks(DEFAULT_SHOCKS)}>Reset assumptions</button>}>
            <Callout tone="warn" title="Illustrative, not a forecast">The shock sizes are editable assumptions, not fund data. Impacts are first-order (weight × shock) and ignore correlations, hedges and fund-specific betas, which are not disclosed.</Callout>
            <div className="overflow-x-auto mt-3">
              <table className="dt min-w-[680px]">
                <thead><tr><th>Scenario</th><th className="w-36">Shock (assumption)</th><th className="text-right w-32">Portfolio impact</th><th>Basis</th></tr></thead>
                <tbody>
                  {scen.map((s) => (
                    <tr key={s.k}>
                      <td className="text-sm">{s.name}</td>
                      <td><div className="flex items-center gap-1"><input type="number" step={1} value={shocks[s.k]} onChange={(e) => setShocks({ ...shocks, [s.k]: +e.target.value })} className="input h-7 w-20 num text-right" aria-label={`${s.name} shock percent`} /><span className="text-xs text-mute">%</span></div></td>
                      <td className={cx("num text-right", tone(s.impact))}>{fmtPct(s.impact)}</td>
                      <td className="text-xs text-mute">{s.basis}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="text-sm">Liquidity restrictions</td>
                    <td className="text-xs text-mute">From fund terms</td>
                    <td className="num text-right">{(100 - lockedW).toFixed(1)}%</td>
                    <td className="text-xs text-mute">Share of the portfolio not under a lock-in or closed-ended term. Daily dealing: {dailyW.toFixed(1)}%. Gates and suspensions are not disclosed.</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {unknownW > 0 && <p className="text-xs text-warn mt-2 flex items-center gap-1.5"><AlertTriangle size={12} />{unknownW.toFixed(1)}% sits in funds whose asset class is a hedge fund, commodity or not disclosed; no shock is applied to it.</p>}
          </Panel>

          <Panel className="mt-3" title="What cannot be calculated" sub="and why">
            <ul className="text-sm text-mute flex flex-col gap-1.5 list-disc pl-5">
              {norm.filter((h) => !hasRiskSeries(h.f.id)).length > 0 && <li>Volatility, drawdown and correlation for {norm.filter((h) => !hasRiskSeries(h.f.id)).map((h) => h.f.name).join(", ")}: no daily NAV series has been collected.</li>}
              <li>Expected return and Sharpe ratio of the portfolio: no fund has a full year of GIFT-vehicle history in the daily series, and forecasts are out of scope.</li>
              <li>Look-through holdings overlap: most funds publish top-10 lists without full weights.</li>
              {norm.some((h) => !sectors(h.f).length) && <li>Sector exposure for {norm.filter((h) => sectors(h.f).length < 3).length} of {norm.length} funds: sector weights are not published.</li>}
              <li>Duration and credit quality: not disclosed by any GIFT credit fund in the dataset, so rate and credit scenarios rely on your shock assumption.</li>
              <li>Tax drag: depends on the investor's residency and holding period; see each fund's Eligibility tab.</li>
            </ul>
            <div className="mt-3 text-2xs text-faint flex items-center gap-1">Risk-free rate for Sharpe on fund pages is set in <a className="link" href="#settings">Settings</a>.<InfoTip content="Default 0%. No risk-free series is bundled." /></div>
          </Panel>
        </>
      )}
    </Page>
  );
}
