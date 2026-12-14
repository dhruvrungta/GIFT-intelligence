import { Fragment, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, Download, ExternalLink, Minus, Search, X } from "lucide-react";
import { DATA, FUND_BY_ID, FUNDS, META } from "../lib/data";
import { fmtDate, host, isNA, safeUrl } from "../lib/format";
import { saveFile, toCsv } from "../lib/platform";
import type { Doc, Fund } from "../lib/types";
import { Page, PageHeader, AsOf } from "../components/page";
import { BarList } from "../components/charts";
import { FundLink } from "../components/fund";
import { cx, Empty, InfoTip, MultiSelect, Tabs, Tip, useToast, VBadge } from "../components/ui";

type SortKey = "id" | "title" | "type" | "published" | "funds" | "verification";

const FIELDS: { key: string; label: string; has: (f: Fund) => boolean; why: string }[] = [
  { key: "nav", label: "NAV", has: (f) => f.nav.value !== null, why: "No NAV published by the manager or aggregators" },
  { key: "factsheet", label: "Factsheet", has: (f) => f.documents.some((d) => /Factsheet|Presentation|Portfolio disclosure|Offer document/.test(DATA.documents.find((x) => x.id === d)?.type ?? "")), why: "No factsheet, presentation or offer document found" },
  { key: "fees", label: "Fees", has: (f) => !isNA(f.fees.ter) || !isNA(f.fees.mgmt), why: "Neither TER nor management fee disclosed" },
  { key: "aum", label: "AUM", has: (f) => !isNA(f.aum.text), why: "No AUM figure published" },
  { key: "portfolio", label: "Portfolio", has: (f) => !!(f.holdings.top || f.holdings.sector || f.holdings.allocation), why: "No holdings or allocation disclosed" },
  { key: "eligibility", label: "Eligibility", has: (f) => !isNA(f.eligibility.investors) && !isNA(f.eligibility.minimum), why: "Eligible investors or minimum not stated" },
];

export default function Sources() {
  const toast = useToast();
  const [tab, setTab] = useState<"docs" | "missing" | "rules">("docs");
  const [q, setQ] = useState(() => { const d = sessionStorage.getItem("gi:doc"); return d ?? ""; });
  const [open, setOpen] = useState<string | null>(() => { const d = sessionStorage.getItem("gi:doc"); sessionStorage.removeItem("gi:doc"); return d; });
  const [types, setTypes] = useState<string[]>([]);
  const [ver, setVer] = useState<string[]>([]);
  const [kinds, setKinds] = useState<string[]>([]);
  const [fundF, setFundF] = useState<string[]>([]);
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: "id", desc: false });
  const [missOnly, setMissOnly] = useState<string | null>(null);

  useEffect(() => {
    const on = () => { const d = sessionStorage.getItem("gi:doc"); if (d) { sessionStorage.removeItem("gi:doc"); setTab("docs"); setQ(d); setOpen(d); } };
    window.addEventListener("gi:doc", on);
    return () => window.removeEventListener("gi:doc", on);
  }, []);

  const count = (get: (d: Doc) => string) => {
    const m = new Map<string, number>();
    DATA.documents.forEach((d) => m.set(get(d), (m.get(get(d)) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }));
  };
  const KIND_LABEL: Record<string, string> = { primary: "Manager (primary)", regulator: "Regulator", secondary: "Aggregator (secondary)", press: "Press / news", none: "Unknown" };
  const opts = useMemo(() => ({
    type: count((d) => d.type), ver: count((d) => d.verification), kind: count((d) => KIND_LABEL[d.sourceKind] ?? d.sourceKind),
    fund: FUNDS.map((f) => ({ value: f.id, label: f.name, count: f.documents.length })).sort((a, b) => a.label.localeCompare(b.label)),
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const docs = useMemo(() => {
    const ql = q.toLowerCase().trim();
    const out = DATA.documents.filter((d) => {
      if (ql && !`${d.id} ${d.title} ${d.url ?? ""} ${d.usedFor ?? ""} ${d.funds.map((f) => FUND_BY_ID[f]?.name).join(" ")}`.toLowerCase().includes(ql)) return false;
      if (types.length && !types.includes(d.type)) return false;
      if (ver.length && !ver.includes(d.verification)) return false;
      if (kinds.length && !kinds.includes(KIND_LABEL[d.sourceKind] ?? d.sourceKind)) return false;
      if (fundF.length && !d.funds.some((f) => fundF.includes(f))) return false;
      return true;
    });
    const val = (d: Doc): string | number => ({ id: d.id, title: d.title.toLowerCase(), type: d.type, published: d.published ?? "", funds: d.funds.length, verification: d.verification }[sort.k]);
    out.sort((a, b) => { const x = val(a), y = val(b); const c = x < y ? -1 : x > y ? 1 : 0; return sort.desc ? -c : c; });
    return out;
  }, [q, types, ver, kinds, fundF, sort]); // eslint-disable-line react-hooks/exhaustive-deps

  const th = (k: SortKey, label: string, cls?: string) => (
    <th className={cls}><button className={cx("inline-flex items-center gap-1 uppercase hover:text-fg", sort.k === k && "text-fg")} onClick={() => setSort({ k, desc: sort.k === k ? !sort.desc : false })}>{label}{sort.k === k && (sort.desc ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}</button></th>
  );

  const exportDocs = async () => {
    const rows = [["Doc ID", "Document", "Funds", "Type", "Source kind", "URL", "Publication date", "Retrieval date", "Verification", "Last reviewed", "Page", "Used for"],
      ...docs.map((d) => [d.id, d.title, d.funds.map((f) => FUND_BY_ID[f]?.name).join("; ") || "Market-wide", d.type, d.sourceKind, d.url ?? "N/A", d.published ?? "Not recorded", d.retrieved, d.verification, d.lastReviewed, "Not recorded", d.usedFor ?? ""])];
    const r = await saveFile("gift-source-register.csv", toCsv(rows), "text/csv");
    toast(r === "declined" ? "Download cancelled" : `Exported ${docs.length} documents`, r === "declined" ? "warn" : "pos");
  };

  const missing = FIELDS.map((fl) => ({ key: fl.key, label: fl.label, value: FUNDS.filter((f) => !fl.has(f)).length }));
  const matrix = FUNDS.filter((f) => !missOnly || !FIELDS.find((x) => x.key === missOnly)!.has(f)).sort((a, b) => a.quality.score - b.quality.score);
  const exportMissing = async () => {
    const rows = [["Fund", "Category", ...FIELDS.map((f) => f.label), "Completeness %"], ...FUNDS.map((f) => [f.name, f.categoryShort, ...FIELDS.map((fl) => (fl.has(f) ? "Available" : "Missing")), String(Math.round(f.quality.score * 100))])];
    const r = await saveFile("gift-missing-data.csv", toCsv(rows), "text/csv");
    toast(r === "declined" ? "Download cancelled" : "Missing-data matrix exported", r === "declined" ? "warn" : "pos");
  };
  const clear = () => { setQ(""); setTypes([]); setVer([]); setKinds([]); setFundF([]); };

  return (
    <Page>
      <PageHeader title="Sources & Documents" sub="Provenance for every figure in the platform: which document it came from, when it was published and retrieved, and whether it is verified." meta={<AsOf />}
        actions={tab === "docs" ? <button className="btn" onClick={exportDocs}><Download size={14} />Export {docs.length}</button> : tab === "missing" ? <button className="btn" onClick={exportMissing}><Download size={14} />Export matrix</button> : null} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        {[
          ["Documents", DATA.documents.length, "in the provenance register"],
          ["Primary sources", DATA.documents.filter((d) => d.verification === "verified").length, "manager or regulator"],
          ["Secondary / press", DATA.documents.filter((d) => d.verification !== "verified").length, "aggregators and news"],
          ["With publication date", DATA.documents.filter((d) => d.published).length, "others record retrieval date only"],
        ].map(([l, v, s]) => (
          <div key={String(l)} className="panel p-4"><div className="label">{l}</div><div className="text-2xl font-semibold num mt-1">{v}</div><div className="text-xs text-mute mt-1">{s}</div></div>
        ))}
      </div>

      <div className="panel">
        <Tabs className="px-2" value={tab} onChange={setTab} tabs={[{ id: "docs", label: "Provenance register" }, { id: "missing", label: "Missing data" }, { id: "rules", label: "Regulatory & tax rules" }]} />

        {tab === "docs" && (
          <>
            <div className="p-3 flex flex-wrap items-center gap-2 border-b border-line">
              <div className="relative w-full sm:w-72">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
                <input className="input pl-8" placeholder="Search title, URL, fund, ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search documents" />
              </div>
              <MultiSelect label="Type" options={opts.type} value={types} onChange={setTypes} />
              <MultiSelect label="Source" options={opts.kind} value={kinds} onChange={setKinds} />
              <MultiSelect label="Verification" options={opts.ver} value={ver} onChange={setVer} />
              <MultiSelect label="Fund" options={opts.fund} value={fundF} onChange={setFundF} width={340} />
              {(q || types.length || ver.length || kinds.length || fundF.length) ? <button className="btn btn-ghost btn-sm" onClick={clear}><X size={12} />Clear</button> : null}
            </div>
            <div className="overflow-x-auto">
              <table className="dt min-w-[980px]">
                <thead><tr><th className="w-6" />{th("id", "ID")}{th("title", "Document")}{th("funds", "Funds")}{th("type", "Type")}<th>URL</th>{th("published", "Published")}<th>Retrieved</th>{th("verification", "Verification")}<th>Reviewed</th></tr></thead>
                <tbody>
                  {docs.map((d) => {
                    const u = safeUrl(d.url);
                    const isOpen = open === d.id;
                    return (
                      <Fragment key={d.id}>
                        <tr className="cursor-pointer" onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) setOpen(isOpen ? null : d.id); }}>
                          <td>{isOpen ? <ChevronDown size={13} className="text-mute" /> : <ChevronRight size={13} className="text-mute" />}</td>
                          <td className="num text-xs text-mute">{d.id}</td>
                          <td className="max-w-[300px]"><span className="block truncate" title={d.title}>{d.title}</span></td>
                          <td className="text-xs text-mute max-w-[160px]">{d.funds.length === 0 ? "Market-wide" : d.funds.length === 1 ? <span className="block truncate">{FUND_BY_ID[d.funds[0]]?.name}</span> : <Tip content={d.funds.map((f) => FUND_BY_ID[f]?.name).join(", ")}><span>{d.funds.length} funds</span></Tip>}</td>
                          <td className="text-xs text-mute whitespace-nowrap">{d.type}</td>
                          <td className="text-xs max-w-[150px] truncate">{u ? <a className="link" href={u} target="_blank" rel="noreferrer noopener">{host(u)}</a> : <span className="text-faint">Not recorded</span>}</td>
                          <td className="num text-xs whitespace-nowrap">{d.published ? fmtDate(d.published) : <span className="text-faint">Not recorded</span>}</td>
                          <td className="num text-xs text-mute whitespace-nowrap">{fmtDate(d.retrieved)}</td>
                          <td><VBadge v={d.verification} /></td>
                          <td className="num text-xs text-mute whitespace-nowrap">{fmtDate(d.lastReviewed)}</td>
                        </tr>
                        {isOpen && (
                          <tr><td colSpan={10} className="!h-auto bg-bg2/50 py-3">
                            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-4 pl-6">
                              <dl className="kv text-xs">
                                <dt>Title</dt><dd>{d.title}</dd>
                                <dt>URL</dt><dd>{u ? <a className="link break-all" href={u} target="_blank" rel="noreferrer noopener">{u}</a> : "No URL recorded: the document is named in the research notes"}</dd>
                                <dt>Source kind</dt><dd>{KIND_LABEL[d.sourceKind]}{d.registerType && ` · ${d.registerType}`}</dd>
                                <dt>Dates</dt><dd>Published {d.published ? fmtDate(d.published) : "not recorded"} · retrieved {fmtDate(d.retrieved)} · last reviewed {fmtDate(d.lastReviewed)}{d.dateText && ` · register note: ${d.dateText}`}</dd>
                                <dt>Page</dt><dd>Not recorded during research</dd>
                                <dt>Used for</dt><dd>{d.usedFor ?? "Fund fields listed below"}</dd>
                                <dt>Funds</dt><dd className="flex flex-wrap gap-x-3 gap-y-1">{d.funds.length ? d.funds.map((f) => <FundLink key={f} id={f} className="link" />) : "Market-wide"}</dd>
                              </dl>
                              {u && <a className="btn btn-sm self-start" href={u} target="_blank" rel="noreferrer noopener"><ExternalLink size={12} />Open document</a>}
                            </div>
                          </td></tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
              {!docs.length && <Empty icon={<Search size={22} />} title="No documents match" action={<button className="btn" onClick={clear}>Clear filters</button>} />}
            </div>
          </>
        )}

        {tab === "missing" && (
          <div className="p-4 flex flex-col gap-4">
            <div className="grid grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)] gap-4">
              <div>
                <h3 className="panel-t mb-1">Researched funds missing each field</h3>
                <p className="text-xs text-mute mb-3">Of {FUNDS.length} researched funds. Click a bar to list them. The other {DATA.schemes.filter((x) => x.research !== "Researched").length} register-only schemes publish none of these fields.</p>
                <BarList rows={missing} onClick={(k) => setMissOnly(missOnly === k ? null : k)} active={missOnly ? [missOnly] : []} fmt={(v) => `${v} / ${FUNDS.length}`} />
                <div className="mt-4 rounded-md border border-line p-3 text-xs text-mute">
                  <div className="text-fg text-sm font-medium mb-1">Why data is missing</div>
                  <ul className="list-disc pl-4 flex flex-col gap-1">
                    <li>Restricted AIFs are private placements and report to investors only.</li>
                    <li>New schemes (launched in 2026) have no track record or factsheet yet.</li>
                    <li>Feeder funds often publish the master fund's figures, which are labelled and not shown as the feeder's.</li>
                  </ul>
                </div>
              </div>
              <div className="min-w-0">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="panel-t">{missOnly ? `Missing ${FIELDS.find((f) => f.key === missOnly)?.label}` : "Field coverage by fund"} <span className="num text-mute text-xs">{matrix.length}</span></h3>
                  {missOnly && <button className="btn btn-ghost btn-sm" onClick={() => setMissOnly(null)}><X size={12} />Show all</button>}
                </div>
                <div className="overflow-auto max-h-[560px] border border-line rounded-md">
                  <table className="dt min-w-[640px]">
                    <thead><tr><th>Fund</th>{FIELDS.map((f) => <th key={f.key} className="text-center"><span className="inline-flex items-center gap-1">{f.label}<InfoTip content={`Missing means: ${f.why.toLowerCase()}.`} /></span></th>)}<th className="text-right">Complete</th></tr></thead>
                    <tbody>
                      {matrix.map((f) => (
                        <tr key={f.id}>
                          <td className="max-w-[260px]"><FundLink id={f.id} className="block truncate" /></td>
                          {FIELDS.map((fl) => (
                            <td key={fl.key} className="text-center">{fl.has(f) ? <Check size={14} className="inline text-pos" aria-label="available" /> : <Tip content={fl.why}><Minus size={14} className="inline text-faint" aria-label="missing" /></Tip>}</td>
                          ))}
                          <td className="num text-right text-xs">{Math.round(f.quality.score * 100)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "rules" && (
          <div className="overflow-x-auto">
            <table className="dt min-w-[860px]">
              <thead><tr><th className="w-10">ID</th><th className="w-56">Topic</th><th>Rule</th><th className="w-40">Applies to</th><th className="w-64">Source</th></tr></thead>
              <tbody>
                {DATA.taxRules.map((r, i) => {
                  const u = safeUrl((r.Source.match(/https:\/\/[^\s;,)]+/) || [null])[0]);
                  return (
                    <tr key={i} className="align-top">
                      <td className="num text-xs text-mute !h-auto py-2.5">R{i + 1}</td>
                      <td className="text-sm !h-auto py-2.5 font-medium">{r.Topic}</td>
                      <td className="text-sm text-mute !h-auto py-2.5">{r.Rule}</td>
                      <td className="text-xs text-mute !h-auto py-2.5">{r["Applies to"]}</td>
                      <td className="text-xs !h-auto py-2.5">{u ? <a className="link" href={u} target="_blank" rel="noreferrer noopener">{host(u)}</a> : null} <span className="text-mute">{r.Source.replace(/https:\/\/\S+/g, "").trim()}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="px-4 py-2 text-2xs text-faint">Rules as compiled on {fmtDate(META.asOf)}. Tax law changes; confirm with current notifications before acting.</p>
          </div>
        )}
      </div>
    </Page>
  );
}
