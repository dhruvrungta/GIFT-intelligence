import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowUpRight, Download, ExternalLink } from "lucide-react";
import { DATA, FUND_BY_ID, FUNDS, META, REGION_LABEL } from "../lib/data";
import { fmtDate, fmtUsdM, safeUrl, host } from "../lib/format";
import { saveFile, toCsv } from "../lib/platform";
import { go } from "../lib/router";
import { AsOf, Page, PageHeader } from "../components/page";
import { BarList, ChartTip, GRID } from "../components/charts";
import { REGION_COUNTRIES, WorldMap } from "../components/charts/WorldMap";
import { CatChip, FundLink } from "../components/fund";
import { cx, InfoTip, Panel, Segmented, Tabs, Tip, useToast, VBadge } from "../components/ui";

const B = META.registerBreakdown;
const SCHEME_CATS = ["Retail Scheme", "Category I AIF", "Category II AIF", "Category III AIF", "Angel Fund"];
const FME_CATS = ["Registered FME (Non-Retail)", "Registered FME (Retail)", "Authorised FME"];
const schemeTotal = SCHEME_CATS.reduce((s, k) => s + (B[k] ?? 0), 0);
const fmeTotal = FME_CATS.reduce((s, k) => s + (B[k] ?? 0), 0);
const verifiedFunds = FUNDS.filter((f) => [f.nav.status, f.fees.status, f.eligibility.status].includes("verified"));

function count<T>(xs: T[], key: (x: T) => string | null | undefined) {
  const m = new Map<string, number>();
  xs.forEach((x) => { const k = key(x) ?? "Not disclosed"; m.set(k, (m.get(k) ?? 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: k, value: v }));
}

function Kpi({ label, value, sub, src, date, tip }: { label: string; value: string; sub: string; src: string; date: string; tip: string }) {
  return (
    <div className="panel p-4 min-w-0">
      <div className="flex items-center justify-between">
        <span className="label">{label}</span>
        <InfoTip content={<div><div>{tip}</div><div className="mt-1 text-mute">Source: {src}</div><div className="text-mute">Observed: {fmtDate(date)}</div></div>} />
      </div>
      <div className="mt-2 text-[28px] leading-none font-semibold num tracking-tight">{value}</div>
      <div className="mt-2 text-xs text-mute">{sub}</div>
      <div className="mt-1 text-2xs text-faint">As of {fmtDate(date)} · {src}</div>
    </div>
  );
}

export default function Overview() {
  const toast = useToast();
  const [dist, setDist] = useState<"category" | "asset" | "eligibility" | "currency" | "strategy">("category");
  const [country, setCountry] = useState<{ iso: string; name: string } | null>(null);
  const [updTab, setUpdTab] = useState<"all" | "NAV" | "AUM" | "Document" | "Regulatory">("all");
  const [lbSort, setLbSort] = useState<"funds" | "aum">("funds");

  const distRows = useMemo(() => {
    switch (dist) {
      case "category": return SCHEME_CATS.map((k) => ({ key: k, label: k, value: B[k] ?? 0 })).sort((a, b) => b.value - a.value);
      case "asset": return count(FUNDS, (f) => f.assetBucket);
      case "strategy": return count(FUNDS, (f) => (f.strategy ?? "").split(/[;,(]/)[0].trim().replace(/^./, (c) => c.toUpperCase()) || null).slice(0, 12);
      case "eligibility": return [
        { key: "retail", label: "Retail schemes (open to the public)", value: B["Retail Scheme"] ?? 0 },
        { key: "restricted", label: "Restricted AIFs (accredited or USD 150k minimum)", value: schemeTotal - (B["Retail Scheme"] ?? 0) },
      ];
      case "currency": return count(FUNDS, (f) => f.currency ? `${f.currency}-denominated` : null);
    }
  }, [dist]);
  const distTotal = dist === "category" || dist === "eligibility" ? schemeTotal : FUNDS.length;
  const distNote = dist === "category" || dist === "eligibility"
    ? `All ${schemeTotal} schemes in the IFSCA register.`
    : `${FUNDS.length} researched funds. The other ${schemeTotal - FUNDS.length} register schemes publish no ${dist === "currency" ? "currency" : dist === "asset" ? "asset class" : "strategy"}.`;

  const countryCounts = useMemo(() => {
    const m: Record<string, number> = {};
    FUNDS.forEach((f) => {
      const isos = new Set(f.regions.flatMap((r) => REGION_COUNTRIES[r] ?? []));
      isos.forEach((i) => { m[i] = (m[i] ?? 0) + 1; });
    });
    return m;
  }, []);
  const countryFunds = country ? FUNDS.filter((f) => f.regions.some((r) => (REGION_COUNTRIES[r] ?? []).includes(country.iso))) : [];
  const regionRows = count(FUNDS.flatMap((f) => f.regions), (r) => REGION_LABEL[r] ?? r);

  const leaderboard = useMemo(() => {
    const m = new Map<string, { fme: string; funds: string[]; aum: number; aumKnown: number; retail: boolean; cats: Set<string> }>();
    FUNDS.forEach((f) => {
      const k = f.fme ?? "Not disclosed";
      const e = m.get(k) ?? { fme: k, funds: [], aum: 0, aumKnown: 0, retail: false, cats: new Set() };
      e.funds.push(f.id);
      if (f.aum.usdM !== null && !f.aum.isMaster) { e.aum += f.aum.usdM; e.aumKnown++; }
      e.retail ||= f.retail;
      e.cats.add(f.categoryShort);
      m.set(k, e);
    });
    const findLicence = (name: string) => {
      const n = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const cands = DATA.fmes.filter((x) => { const k = x.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); return k === n || k.startsWith(n) || n.startsWith(k); });
      return (cands.find((x) => /FME/.test(x.type)) ?? cands[0])?.type ?? null;
    };
    return [...m.values()].map((e) => ({ ...e, licence: findLicence(e.fme) }))
      .sort((a, b) => (lbSort === "funds" ? b.funds.length - a.funds.length || b.aum - a.aum : b.aum - a.aum || b.funds.length - a.funds.length));
  }, [lbSort]);

  const timeline = useMemo(() => {
    const m = new Map<string, number>();
    DATA.timeline.forEach((t) => {
      const y = +t.date.slice(0, 4), q = Math.ceil(+t.date.slice(5, 7) / 3);
      if (y < 2022) return;
      m.set(`${y} Q${q}`, (m.get(`${y} Q${q}`) ?? 0) + 1);
    });
    const keys: string[] = [];
    for (let y = 2022; y <= 2026; y++) for (let q = 1; q <= 4; q++) keys.push(`${y} Q${q}`);
    return keys.map((k) => ({ q: k, n: m.get(k) ?? 0 }));
  }, []);
  const preTimeline = DATA.timeline.filter((t) => +t.date.slice(0, 4) < 2022).length;

  const coverage = useMemo(() => SCHEME_CATS.map((c) => {
    const total = B[c] ?? 0;
    const short = c === "Retail Scheme" ? "Retail scheme" : c === "Angel Fund" ? "Angel fund" : c.replace("Category ", "Cat ");
    const researched = DATA.schemes.filter((s) => s.research === "Researched" && s.inRegister && s.categoryShort === short).length;
    return { c: short, total, researched };
  }), []);
  const fieldCov = useMemo(() => {
    const keys = ["nav", "aum", "fees", "minimum", "returns", "holdings", "benchmark", "documents"];
    const LBL: Record<string, string> = { nav: "NAV", aum: "AUM", fees: "Fees", minimum: "Minimum", returns: "Returns", holdings: "Holdings", benchmark: "Benchmark", documents: "Documents" };
    return keys.map((k) => ({ key: k, label: LBL[k], value: FUNDS.filter((f) => f.quality.have.includes(k)).length }));
  }, []);

  const updates = DATA.updates.filter((u) => updTab === "all" || u.kind === updTab).slice(0, 14);

  const exportOverview = async () => {
    const rows: (string | number | null)[][] = [["Section", "Item", "Value", "Basis", "As of", "Source"]];
    SCHEME_CATS.forEach((k) => rows.push(["Register", k, B[k] ?? 0, "IFSCA register entries", META.registerObserved, META.registerUrl]));
    FME_CATS.forEach((k) => rows.push(["Register", k, B[k] ?? 0, "IFSCA register entries", META.registerObserved, META.registerUrl]));
    leaderboard.forEach((l) => rows.push(["FME leaderboard", l.fme, l.funds.length, `researched funds; disclosed feeder AUM USD m ${l.aumKnown ? l.aum.toFixed(1) : "N/A"}`, META.asOf, "Research dataset"]));
    const r = await saveFile(`gift-market-overview-${META.asOf}.csv`, toCsv(rows), "text/csv");
    toast(r === "declined" ? "Download cancelled" : "Overview exported as CSV", r === "declined" ? "warn" : "pos");
  };

  return (
    <Page>
      <PageHeader title="Market Overview" sub="The GIFT City (IFSC) fund market as registered with IFSCA, and what can be verified about it from public documents."
        meta={<AsOf />}
        actions={<>
          <a className="btn" href={META.registerUrl} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} />IFSCA register</a>
          <button className="btn" onClick={exportOverview}><Download size={14} />Export</button>
        </>} />

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Kpi label="Registered schemes" value={String(schemeTotal)} sub={`${B["Category III AIF"]} Cat III · ${B["Category II AIF"]} Cat II · ${B["Category I AIF"]} Cat I · ${B["Retail Scheme"]} retail · ${B["Angel Fund"]} angel`} src="IFSCA register" date={META.registerObserved} tip="Count of scheme entries in the IFSCA directory under Fund Management. One further scheme reported in the press is tracked but not counted." />
        <Kpi label="Fund management entities" value={String(fmeTotal)} sub={`${B["Registered FME (Non-Retail)"]} non-retail · ${B["Registered FME (Retail)"]} retail · ${B["Authorised FME"]} authorised · plus ${B["Portfolio Management Services"]} PMS`} src="IFSCA register" date={META.registerObserved} tip="FMEs registered or authorised by IFSCA. PMS licences are listed separately." />
        <Kpi label="Retail-accessible schemes" value={String(B["Retail Scheme"])} sub={`${FUNDS.filter((f) => f.residentAccess === "yes").length} researched funds confirm resident-Indian access via LRS`} src="IFSCA register; fund documents" date={META.registerObserved} tip="Retail schemes can be offered to the public. Restricted AIFs need accredited status or a USD 150k minimum." />
        <Kpi label="Funds with verified data" value={String(verifiedFunds.length)} sub={`of ${FUNDS.length} researched · ${schemeTotal - FUNDS.length + 1} schemes are register-only`} src="Manager sites and documents" date={META.asOf} tip="Researched funds with at least one of NAV, fees or minimum taken from a primary source. Others rely on aggregators or press, or publish nothing." />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] gap-3 mt-3">
        <Panel title="Distribution" bodyClass="p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-1">
            <Segmented value={dist} onChange={setDist} options={[{ id: "category", label: "Category" }, { id: "asset", label: "Asset class" }, { id: "strategy", label: "Strategy" }, { id: "eligibility", label: "Eligibility" }, { id: "currency", label: "Currency" }]} />
            <span className="text-2xs text-faint">{distNote}</span>
          </div>
          <BarList rows={distRows} total={distTotal}
            onClick={dist === "category" ? (k) => { sessionStorage.setItem("gi:universe-cat", k === "Retail Scheme" ? "Retail scheme" : k.replace("Category ", "Cat ").replace("Angel Fund", "Angel fund")); go("universe"); } : undefined} />
          {dist === "category" && <div className="text-2xs text-faint mt-2 px-1.5">Click a category to open it in the Fund Universe.</div>}
        </Panel>

        <Panel title="Geographic exposure" sub="Stated mandate geography of researched funds" bodyClass="p-3">
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_220px] gap-3">
            <WorldMap counts={countryCounts} selected={country?.iso} onSelect={(iso, name) => setCountry(iso ? { iso, name } : null)} height={270} />
            <div className="min-w-0">
              {country ? (
                <div>
                  <div className="flex items-center justify-between mb-1"><span className="text-sm font-medium truncate">{country.name}</span><button className="text-xs link shrink-0 ml-2" onClick={() => setCountry(null)}>Clear</button></div>
                  <div className="text-2xs text-faint mb-2">{countryFunds.length} funds whose stated mandate covers it, including global and emerging-market mandates</div>
                  <div className="flex flex-col gap-1 max-h-[210px] overflow-auto">
                    {countryFunds.map((f) => <FundLink key={f.id} id={f.id} className="text-sm truncate block shrink-0 leading-5 py-0.5" />)}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="label mb-2">By region</div>
                  <BarList rows={regionRows} />
                  <div className="text-2xs text-faint mt-2 px-1.5">Click a country to list its funds. Classification uses each fund's stated geography, not its holdings.</div>
                </div>
              )}
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-3 mt-3">
        <Panel title="FME leaderboard" sub="Researched funds by manager" bodyClass="p-0"
          actions={<Segmented value={lbSort} onChange={setLbSort} options={[{ id: "funds", label: "Funds" }, { id: "aum", label: "Disclosed AUM" }]} />}>
          <div className="max-h-[360px] overflow-auto">
            <div className="min-w-[560px]">
            <table className="dt">
              <thead><tr><th>#</th><th>Fund management entity</th><th>Licence</th><th className="text-right">Funds</th><th className="text-right"><span className="inline-flex items-center gap-1">Feeder AUM<InfoTip content="Sum of disclosed AUM of the GIFT vehicles themselves, in USD. Master-fund and programme figures are excluded. N/A when no figure is public." /></span></th></tr></thead>
              <tbody>
                {leaderboard.map((l, i) => (
                  <tr key={l.fme}>
                    <td className="num text-faint w-8">{i + 1}</td>
                    <td className="max-w-[260px]"><Tip className="max-w-full" content={<div>{l.funds.map((id) => <div key={id}>{FUND_BY_ID[id].name}</div>)}</div>}><span className="truncate block">{l.fme}</span></Tip></td>
                    <td className="text-xs text-mute whitespace-nowrap">{l.licence?.replace("Registered FME", "FME") ?? <span className="text-faint">Not matched</span>}</td>
                    <td className="num text-right">{l.funds.length}</td>
                    <td className="num text-right">{l.aumKnown ? fmtUsdM(l.aum) : <span className="text-faint">N/A</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </Panel>

        <Panel title="Launch timeline" sub="Inception dates of researched funds, by quarter" bodyClass="p-3">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={timeline} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="q" axisLine={false} tickLine={false} interval={3} tickFormatter={(q) => q.slice(0, 4)} />
              <YAxis allowDecimals={false} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: "rgb(var(--hover))" }} content={<ChartTip fmt={(v) => `${v} fund${v === 1 ? "" : "s"}`} labelFmt={(l) => l} />} />
              <Bar dataKey="n" name="Launches" fill="rgb(var(--accent))" radius={[2, 2, 0, 0]} maxBarSize={18} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
          <div className="text-2xs text-faint mt-1">{DATA.timeline.length} of {FUNDS.length} researched funds disclose an inception date{preTimeline ? `; ${preTimeline} before 2022 not shown` : ""}. Feeder launch dates, not master-fund dates.</div>
          <div className="mt-3 flex flex-col gap-1">
            {[...DATA.timeline].reverse().slice(0, 4).map((t) => (
              <div key={t.fundId} className="flex items-center gap-2 text-sm"><span className="num text-xs text-mute w-20 shrink-0">{fmtDate(t.date)}</span><FundLink id={t.fundId} className="truncate flex-1" /><CatChip cat={t.category} /></div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 mt-3">
        <Panel title="Research coverage" sub="How much of the register has public data" bodyClass="p-4">
          <div className="flex flex-col gap-3">
            {coverage.map((c) => (
              <div key={c.c}>
                <div className="flex items-center justify-between text-sm"><span>{c.c}</span><span className="num text-mute">{c.researched} / {c.total}</span></div>
                <div className="mt-1 h-2 rounded-full bg-line/60 overflow-hidden flex">
                  <div className="h-full bg-accent" style={{ width: `${(c.researched / Math.max(c.total, 1)) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 label mb-2">Field completeness across {FUNDS.length} researched funds</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {fieldCov.map((f) => (
              <div key={f.key} className="rounded-md border border-line px-2.5 py-2">
                <div className="text-xs text-mute">{f.label}</div>
                <div className="num text-base">{f.value}<span className="text-faint text-xs"> / {FUNDS.length}</span></div>
              </div>
            ))}
          </div>
          <a href="#sources" className="mt-3 inline-flex items-center gap-1 text-xs link">Open the missing-data dashboard <ArrowUpRight size={12} /></a>
        </Panel>

        <Panel title="Recently updated" bodyClass="p-0">
          <Tabs className="px-2" value={updTab} onChange={setUpdTab} tabs={[{ id: "all", label: "All" }, { id: "NAV", label: "NAVs" }, { id: "AUM", label: "AUM" }, { id: "Document", label: "Factsheets & docs" }, { id: "Regulatory", label: "Regulatory" }]} />
          <div className="max-h-[330px] overflow-auto">
            {updates.length === 0 && <div className="p-4 text-sm text-mute">No dated observations of this type.</div>}
            {updates.map((u, i) => {
              const f = u.fundId ? FUND_BY_ID[u.fundId] : null;
              const url = safeUrl((u.source ?? "").match(/https:\/\/[^\s;,)]+/)?.[0]);
              return (
                <div key={i} className="flex items-start gap-3 px-4 py-2 border-b border-line/60 hover:bg-hover/40">
                  <span className="num text-xs text-mute w-20 shrink-0 pt-0.5">{fmtDate(u.date)}</span>
                  <span className={cx("chip shrink-0 mt-0.5", u.kind === "NAV" ? "text-pos border-pos/30" : u.kind === "AUM" ? "text-accent border-accent/30" : u.kind === "Regulatory" ? "text-warn border-warn/30" : "text-mute border-line")}>{u.kind}</span>
                  <div className="min-w-0 flex-1">
                    {f ? <FundLink id={f.id} className="text-sm block truncate" /> : <span className="text-sm">IFSCA</span>}
                    <div className="text-xs text-mute truncate">{u.text}</div>
                  </div>
                  {url && <a href={url} target="_blank" rel="noreferrer noopener" className="text-2xs link shrink-0 pt-0.5">{host(url)}</a>}
                  {f && u.kind === "NAV" && <VBadge v={f.nav.status} compact />}
                </div>
              );
            })}
          </div>
        </Panel>
      </div>
    </Page>
  );
}
