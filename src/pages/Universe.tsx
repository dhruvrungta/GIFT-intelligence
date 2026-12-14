import { useEffect, useMemo, useState } from "react";
import {
  createColumnHelper, flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
  type SortingState, type VisibilityState, type SortingFn,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, Bookmark, ChevronLeft, ChevronRight, Columns3, Download, FlaskConical, GitCompare, Search, Star, Trash2, X } from "lucide-react";
import { FUND_BY_ID, REGION_LABEL, SCHEMES, schemeKey } from "../lib/data";
import { fmtPct, fmtUsd, fmtUsdM, isNA, tone } from "../lib/format";
import { saveFile, toCsv } from "../lib/platform";
import { actions, EMPTY_FILTERS, useStore, type UniverseFilters } from "../lib/store";
import { go, fundHref } from "../lib/router";
import type { Fund, Scheme } from "../lib/types";
import { Page, PageHeader, AsOf } from "../components/page";
import { CatChip, QualityBar, RegisterOnly, WatchButton } from "../components/fund";
import { Checkbox, cx, Empty, MultiSelect, NA, NameDialog, Popover, Tip, useToast, VBadge, MenuItem } from "../components/ui";

export interface Row { key: string; s: Scheme; f: Fund | null }
const ROWS: Row[] = SCHEMES.map((s) => ({ key: schemeKey(s), s, f: s.fundId ? FUND_BY_ID[s.fundId] : null }));

const eligibilityOf = (r: Row) => {
  const out = [r.s.retail ? "Retail scheme (public)" : "Restricted (accredited / USD 150k)"];
  if (r.f?.residentAccess === "yes") out.push("Open to resident Indians (LRS)");
  if (r.f?.residentAccess === "no") out.push("Not open to resident Indians");
  return out;
};
const statusOf = (r: Row) => {
  const t = (r.f?.status ?? r.s.status ?? "").toLowerCase();
  if (t.includes("nfo") || t.includes("expected") || t.includes("upcoming")) return "Launching / NFO";
  if (t.includes("active") || t.includes("open")) return "Active";
  if (t.includes("closed") || t.includes("fundrais") || t.includes("first close")) return "Closed-ended / raising";
  return "Registered (private placement)";
};
const liquidityOf = (r: Row) => r.f?.liquidity ?? "Not disclosed";
const r1y = (f: Fund | null): { v: number | null; basis: string | null } => {
  if (!f) return { v: null, basis: null };
  if (f.perf.r1y !== null) return { v: f.perf.r1y, basis: null };
  const t = f.perfText.r1;
  if (!isNA(t) && /%/.test(t ?? "")) {
    const m = (t ?? "").match(/-?\d+(\.\d+)?/);
    if (m) return { v: +m[0], basis: /master/i.test(t ?? "") ? "master" : /underlying/i.test(t ?? "") ? "underlying" : "fund" };
  }
  return { v: null, basis: null };
};
const vol = (f: Fund | null) => f?.perf.vol1y ?? f?.perf.volsi ?? null;

function optionCounts(get: (r: Row) => string | string[] | null, rows = ROWS) {
  const m = new Map<string, number>();
  rows.forEach((r) => {
    const v = get(r);
    (Array.isArray(v) ? v : [v ?? "Not disclosed"]).forEach((x) => m.set(x, (m.get(x) ?? 0) + 1));
  });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }));
}

const OPTS = {
  category: optionCounts((r) => r.s.categoryShort.replace(/ \(per press.*$/, "")),
  fme: optionCounts((r) => r.f?.fme ?? r.s.manager ?? null).filter((o) => o.value !== "Not disclosed"),
  assetClass: optionCounts((r) => (r.f ? r.f.assetBucket : null)),
  geography: optionCounts((r) => (r.f ? r.f.regions.map((x) => REGION_LABEL[x] ?? x) : null)),
  currency: optionCounts((r) => r.f?.currency ?? r.s.currency ?? null),
  eligibility: optionCounts(eligibilityOf),
  research: optionCounts((r) => r.s.research),
  liquidity: optionCounts(liquidityOf),
  status: optionCounts(statusOf),
};

function applyFilters(rows: Row[], F: UniverseFilters, watch: string[]) {
  const q = F.q.trim().toLowerCase();
  return rows.filter((r) => {
    if (q) {
      const hay = `${r.s.name} ${r.f?.name ?? ""} ${r.f?.fme ?? r.s.manager ?? ""} ${r.f?.strategy ?? ""} ${r.f?.benchmark ?? ""} ${r.s.sr}`.toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    if (F.category.length && !F.category.includes(r.s.categoryShort.replace(/ \(per press.*$/, ""))) return false;
    if (F.fme.length && !F.fme.includes(r.f?.fme ?? r.s.manager ?? "")) return false;
    if (F.assetClass.length && !F.assetClass.includes(r.f ? r.f.assetBucket : "Not disclosed")) return false;
    if (F.geography.length && !(r.f ? r.f.regions.map((x) => REGION_LABEL[x] ?? x) : ["Not disclosed"]).some((g) => F.geography.includes(g))) return false;
    if (F.currency.length && !F.currency.includes(r.f?.currency ?? r.s.currency ?? "Not disclosed")) return false;
    if (F.eligibility.length && !eligibilityOf(r).some((e) => F.eligibility.includes(e))) return false;
    if (F.research.length && !F.research.includes(r.s.research)) return false;
    if (F.liquidity.length && !F.liquidity.includes(liquidityOf(r))) return false;
    if (F.status.length && !F.status.includes(statusOf(r))) return false;
    if (F.minMax !== null) { const m = r.f?.eligibility.minUSD; if (m === null || m === undefined || m > F.minMax) return false; }
    if (F.inceptionFrom) { const d = r.f?.inceptionDate; if (!d || d < F.inceptionFrom) return false; }
    if (F.watchOnly && !(r.f && watch.includes(r.f.id))) return false;
    return true;
  });
}

// Missing values always sort last, whichever direction.
const nullsLast = (get: (r: Row) => number | null): SortingFn<Row> => (a, b) => {
  const x = get(a.original), y = get(b.original);
  if (x === null && y === null) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  return x - y;
};

const col = createColumnHelper<Row>();

export default function Universe() {
  const toast = useToast();
  const watch = useStore((s) => s.watchlist);
  const saved = useStore((s) => s.savedFilters);
  const compare = useStore((s) => s.compare);
  const density = useStore((s) => s.settings.density);
  const [F, setF] = useState<UniverseFilters>(() => {
    const q = sessionStorage.getItem("gi:universe-q");
    const cat = sessionStorage.getItem("gi:universe-cat");
    sessionStorage.removeItem("gi:universe-q");
    sessionStorage.removeItem("gi:universe-cat");
    return { ...EMPTY_FILTERS, q: q ?? "", category: cat ? [cat] : [] };
  });
  const [sorting, setSorting] = useState<SortingState>([{ id: "quality", desc: true }]);
  const [visibility, setVisibility] = useState<VisibilityState>({ strategy: false, inception: false, currency: false, asset: false });
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [saveOpen, setSaveOpen] = useState(false);

  useEffect(() => {
    const on = () => { const q = sessionStorage.getItem("gi:universe-q"); if (q !== null) { sessionStorage.removeItem("gi:universe-q"); setF({ ...EMPTY_FILTERS, q }); } };
    window.addEventListener("gi:universe-q", on);
    return () => window.removeEventListener("gi:universe-q", on);
  }, []);

  const rows = useMemo(() => applyFilters(ROWS, F, watch), [F, watch]);
  const set = <K extends keyof UniverseFilters>(k: K, v: UniverseFilters[K]) => setF((p) => ({ ...p, [k]: v }));
  const activeCount = (Object.keys(F) as (keyof UniverseFilters)[]).filter((k) => k !== "q" && JSON.stringify(F[k]) !== JSON.stringify(EMPTY_FILTERS[k])).length;

  const columns = useMemo(() => [
    col.display({
      id: "select", enableHiding: false, size: 34,
      header: ({ table }) => (
        <Checkbox label="Select all on page" checked={table.getIsAllPageRowsSelected()} indeterminate={table.getIsSomePageRowsSelected()} onChange={() => table.toggleAllPageRowsSelected(!table.getIsAllPageRowsSelected())} />
      ),
      cell: ({ row }) => <Checkbox label="Select row" checked={row.getIsSelected()} onChange={() => row.toggleSelected()} />,
    }),
    col.accessor((r) => r.f?.name ?? r.s.name, {
      id: "fund", header: "Fund", enableHiding: false,
      cell: ({ row: { original: r } }) => (
        <div className="flex items-center gap-1 min-w-0">
          {r.f ? <WatchButton id={r.f.id} /> : <span className="w-7 shrink-0" />}
          <div className="min-w-0">
            {r.f ? <a href={fundHref(r.f.id)} className="block truncate text-fg hover:text-accent font-medium max-w-[215px]" title={r.f.name}>{r.f.name}</a>
              : <span className="block truncate text-fg/90 max-w-[215px]" title={r.s.name}>{r.s.name}</span>}
            <span className="text-2xs text-faint num">{r.s.inRegister ? `IFSCA #${r.s.sr}` : "Not in register snapshot (press)"}</span>
          </div>
        </div>
      ),
    }),
    col.accessor((r) => r.f?.fme ?? r.s.manager ?? "", {
      id: "manager", header: "Manager",
      cell: (c) => (c.getValue() ? <span className="block truncate max-w-[150px] text-mute" title={c.getValue()}>{c.getValue()}</span> : <NA why="Register lists the scheme only; the FME is not published for private placements." />),
    }),
    col.accessor((r) => r.s.categoryShort, { id: "category", header: "Category", cell: (c) => <CatChip cat={c.getValue()} /> }),
    col.accessor((r) => r.f?.strategy ?? "", { id: "strategy", header: "Strategy", cell: (c) => (c.getValue() ? <span className="block truncate max-w-[240px] text-mute" title={c.getValue()}>{c.getValue()}</span> : <NA />) }),
    col.accessor((r) => r.f?.assetBucket ?? "", { id: "asset", header: "Asset class", cell: (c) => (c.getValue() && c.getValue() !== "Not disclosed" ? <span className="text-mute whitespace-nowrap">{c.getValue()}</span> : <NA />) }),
    col.accessor((r) => (r.f ? r.f.regions.map((x) => REGION_LABEL[x] ?? x).join(", ") : ""), {
      id: "geography", header: "Geography",
      cell: ({ row: { original: r } }) => (r.f && r.f.regions[0] !== "unknown" ? <Tip content={r.f.geography}><span className="block truncate max-w-[120px] text-mute">{r.f.regions.map((x) => REGION_LABEL[x] ?? x).join(", ")}</span></Tip> : <NA />),
    }),
    col.accessor((r) => r.f?.currency ?? r.s.currency ?? "", { id: "currency", header: "CCY", cell: (c) => (c.getValue() ? <span className="num text-mute">{c.getValue()}</span> : <NA />) }),
    col.accessor((r) => r.f?.aum.usdM ?? null, {
      id: "aum", header: "AUM", sortingFn: nullsLast((r) => r.f?.aum.usdM ?? null),
      cell: ({ row: { original: r } }) => {
        const f = r.f;
        if (!f || f.aum.usdM === null) return f && !isNA(f.aum.text) ? <Tip content={f.aum.text}><span className="text-2xs text-mute">See note</span></Tip> : <NA />;
        return (
          <Tip content={<div>{f.aum.text}<div className="text-mute mt-1">{f.aum.isMaster ? "Master fund / programme figure, not the GIFT vehicle." : "GIFT vehicle."}</div></div>}>
            <span className="num whitespace-nowrap">{fmtUsdM(f.aum.usdM)}{f.aum.isMaster && <span className="text-2xs text-warn ml-1">M</span>}</span>
          </Tip>
        );
      },
    }),
    col.accessor((r) => r.f?.eligibility.minUSD ?? null, {
      id: "minimum", header: "Minimum", sortingFn: nullsLast((r) => r.f?.eligibility.minUSD ?? null),
      cell: ({ row: { original: r } }) => (r.f?.eligibility.minUSD != null ? <Tip content={r.f.eligibility.minimum}><span className="num">{fmtUsd(r.f.eligibility.minUSD)}</span></Tip> : r.s.retail ? <NA /> : <NA why="Restricted scheme. IFSCA rules set USD 150,000 for non-accredited investors, but the scheme's own minimum is not public." />),
    }),
    col.accessor((r) => r1y(r.f).v, {
      id: "r1y", header: "1Y return", sortingFn: nullsLast((r) => r1y(r.f).v),
      cell: ({ row: { original: r } }) => {
        const x = r1y(r.f);
        if (x.v === null) return <NA why={r.f?.inceptionDate && r.f.inceptionDate > "2025-12-11" ? "Fund is less than one year old." : "No one-year return published."} />;
        return (
          <Tip content={x.basis === "master" ? "Master fund return in USD, not the GIFT feeder." : x.basis === "underlying" ? "Underlying fund return." : `Fund return, ${r.f?.perf.shareClass ?? ""} class, as of ${r.f?.perf.asOf ?? r.f?.perfText.asOf ?? "N/A"} (secondary).`}>
            <span className={cx("num", tone(x.v))}>{fmtPct(x.v)}{x.basis && x.basis !== "fund" && <span className="text-2xs text-warn ml-1">{x.basis === "master" ? "M" : "U"}</span>}</span>
          </Tip>
        );
      },
    }),
    col.accessor((r) => vol(r.f), {
      id: "risk", header: "Volatility", sortingFn: nullsLast((r) => vol(r.f)),
      cell: ({ row: { original: r } }) => {
        const v = vol(r.f);
        return v === null ? <NA why="No return series published, so volatility cannot be measured." /> : <Tip content={`Annualised volatility ${r.f?.perf.vol1y !== null ? "1Y" : "since inception"}, secondary source.`}><span className="num">{v.toFixed(1)}%</span></Tip>;
      },
    }),
    col.accessor((r) => r.f?.inceptionDate ?? "", { id: "inception", header: "Inception", cell: (c) => (c.getValue() ? <span className="num text-mute">{c.getValue()}</span> : <NA />) }),
    col.accessor((r) => r.f?.quality.score ?? -1, {
      id: "quality", header: "Data quality",
      cell: ({ row: { original: r } }) => (r.f ? (
        <div className="flex items-center gap-1.5"><QualityBar q={r.f.quality} /><VBadge v={[r.f.nav.status, r.f.fees.status, r.f.eligibility.status].includes("verified") ? "verified" : r.f.nav.status === "stale" ? "stale" : r.f.quality.score > 0 ? "unverified" : "na"} compact /></div>
      ) : <RegisterOnly />),
    }),
  ], []);

  const table = useReactTable({
    data: rows, columns, getRowId: (r) => r.key,
    state: { sorting, columnVisibility: visibility, rowSelection: sel },
    onSortingChange: setSorting, onColumnVisibilityChange: setVisibility, onRowSelectionChange: setSel,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 50 } },
    enableRowSelection: true,
  });

  useEffect(() => { table.setPageIndex(0); }, [F]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedRows = ROWS.filter((r) => sel[r.key]);
  const selectedFunds = selectedRows.filter((r) => r.f).map((r) => r.f!.id);

  const exportRows = async (which: Row[], name: string) => {
    const data = [["IFSCA Sr", "Scheme", "Manager", "Category", "Asset class", "Geography", "Currency", "AUM (USD m)", "AUM basis", "Minimum (USD)", "1Y return %", "1Y basis", "Volatility %", "Research status", "Data completeness %", "Source"]];
    which.forEach((r) => {
      const x = r1y(r.f);
      data.push([r.s.sr, r.f?.name ?? r.s.name, r.f?.fme ?? r.s.manager ?? "N/A", r.s.categoryShort, r.f?.assetBucket ?? "N/A", r.f ? r.f.regions.join("; ") : "N/A",
        r.f?.currency ?? r.s.currency ?? "N/A", r.f?.aum.usdM != null ? String(r.f.aum.usdM) : "N/A", r.f?.aum.isMaster ? "master/programme" : r.f?.aum.usdM != null ? "GIFT vehicle" : "N/A",
        r.f?.eligibility.minUSD != null ? String(r.f.eligibility.minUSD) : "N/A", x.v !== null ? String(x.v) : "N/A", x.basis ?? "N/A", vol(r.f) !== null ? String(vol(r.f)) : "N/A",
        r.s.research, r.f ? String(Math.round(r.f.quality.score * 100)) : "N/A", r.s.source ?? "IFSCA register"]);
    });
    const res = await saveFile(name, toCsv(data), "text/csv");
    toast(res === "declined" ? "Download cancelled" : `Exported ${which.length} rows`, res === "declined" ? "warn" : "pos");
  };

  const addSelectedToCompare = () => {
    const ids = [...new Set([...compare, ...selectedFunds])].slice(0, 5);
    actions.setCompare(ids);
    toast(selectedFunds.length + compare.length > 5 ? "Comparison holds 5 funds; the first 5 were kept." : `${ids.length} funds in comparison`, "pos");
    go("compare");
  };
  const pad = cx("[&_td]:px-2 [&_th]:px-2", density === "compact" ? "" : "[&_td]:h-11");

  return (
    <Page>
      <PageHeader title="Fund Universe" sub="Every scheme in the IFSCA register, with researched detail where public documents exist. Missing values show N/A, never zero."
        meta={<AsOf />}
        actions={<>
          <button className="btn" onClick={() => exportRows(rows, `gift-universe-${rows.length}-schemes.csv`)}><Download size={14} />Export {rows.length}</button>
        </>} />

      <div className="panel">
        <div className="p-3 flex flex-wrap items-center gap-2 border-b border-line">
          <div className="relative w-full sm:w-72">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input className="input pl-8" placeholder="Search name, manager, strategy, benchmark" value={F.q} onChange={(e) => set("q", e.target.value)} aria-label="Search the fund universe" />
          </div>
          <MultiSelect label="Category" options={OPTS.category} value={F.category} onChange={(v) => set("category", v)} />
          <MultiSelect label="Manager" options={OPTS.fme} value={F.fme} onChange={(v) => set("fme", v)} width={340} />
          <MultiSelect label="Asset class" options={OPTS.assetClass} value={F.assetClass} onChange={(v) => set("assetClass", v)} />
          <MultiSelect label="Geography" options={OPTS.geography} value={F.geography} onChange={(v) => set("geography", v)} />
          <MultiSelect label="Currency" options={OPTS.currency} value={F.currency} onChange={(v) => set("currency", v)} />
          <MultiSelect label="Eligibility" options={OPTS.eligibility} value={F.eligibility} onChange={(v) => set("eligibility", v)} width={320} />
          <MultiSelect label="Liquidity" options={OPTS.liquidity} value={F.liquidity} onChange={(v) => set("liquidity", v)} />
          <MultiSelect label="Status" options={OPTS.status} value={F.status} onChange={(v) => set("status", v)} />
          <MultiSelect label="Research" options={OPTS.research} value={F.research} onChange={(v) => set("research", v)} />
          <Popover width={260} trigger={({ toggle }) => (
            <button className={cx("btn btn-sm", (F.minMax !== null || F.inceptionFrom) && "border-accent/60")} onClick={toggle}>Minimum & inception{(F.minMax !== null || F.inceptionFrom) && <span className="num text-accent">•</span>}</button>
          )}>
            <div className="p-3 flex flex-col gap-3">
              <div>
                <label className="label">Maximum minimum ticket (USD)</label>
                <select className="input mt-1.5" value={F.minMax ?? ""} onChange={(e) => set("minMax", e.target.value ? +e.target.value : null)}>
                  <option value="">Any (incl. not disclosed)</option>
                  {[1000, 5000, 10000, 50000, 150000, 1000000].map((v) => <option key={v} value={v}>Up to {fmtUsd(v)}</option>)}
                </select>
                <p className="text-2xs text-faint mt-1">Setting this hides funds that do not disclose a minimum.</p>
              </div>
              <div>
                <label className="label">Launched on or after</label>
                <input type="date" className="input mt-1.5" value={F.inceptionFrom} onChange={(e) => set("inceptionFrom", e.target.value)} />
              </div>
            </div>
          </Popover>
          <button className={cx("btn btn-sm", F.watchOnly && "border-warn/60 text-warn")} onClick={() => set("watchOnly", !F.watchOnly)} aria-pressed={F.watchOnly}><Star size={12} fill={F.watchOnly ? "currentColor" : "none"} />Watchlist</button>
          <div className="flex-1" />
          {(activeCount > 0 || F.q) && <button className="btn btn-ghost btn-sm" onClick={() => setF(EMPTY_FILTERS)}><X size={12} />Clear all</button>}
          <Popover align="right" width={280} trigger={({ toggle }) => <button className="btn btn-sm" onClick={toggle}><Bookmark size={12} />Saved views{saved.length > 0 && <span className="num text-mute">{saved.length}</span>}</button>}>
            {(close) => (
              <div className="py-1">
                <MenuItem icon={<Bookmark size={13} />} onClick={() => { close(); setSaveOpen(true); }}>Save current filters…</MenuItem>
                <div className="border-t border-line my-1" />
                {saved.length === 0 && <div className="px-3 py-2 text-xs text-mute">No saved views yet.</div>}
                {saved.map((s) => (
                  <div key={s.id} className="flex items-center hover:bg-hover">
                    <button className="flex-1 text-left px-3 h-8 text-sm truncate" onClick={() => { setF({ ...EMPTY_FILTERS, ...s.state }); close(); toast(`Applied “${s.name}”`); }}>{s.name}</button>
                    <button className="btn btn-ghost btn-icon btn-sm mr-1" aria-label={`Delete ${s.name}`} onClick={() => actions.deleteFilter(s.id)}><Trash2 size={12} /></button>
                  </div>
                ))}
              </div>
            )}
          </Popover>
          <Popover align="right" width={220} trigger={({ toggle }) => <button className="btn btn-sm" onClick={toggle}><Columns3 size={12} />Columns</button>}>
            <div className="py-1">
              {table.getAllLeafColumns().filter((c) => c.getCanHide()).map((c) => (
                <label key={c.id} className="flex items-center gap-2 px-3 h-7 text-sm hover:bg-hover cursor-pointer">
                  <Checkbox checked={c.getIsVisible()} onChange={() => c.toggleVisibility()} />
                  {typeof c.columnDef.header === "string" ? c.columnDef.header : c.id}
                </label>
              ))}
            </div>
          </Popover>
        </div>

        {selectedRows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-line bg-accent/5">
            <span className="text-sm"><span className="num">{selectedRows.length}</span> selected{selectedFunds.length < selectedRows.length && <span className="text-mute"> ({selectedRows.length - selectedFunds.length} register-only, cannot be compared)</span>}</span>
            <button className="btn btn-sm" disabled={!selectedFunds.length} onClick={addSelectedToCompare}><GitCompare size={12} />Compare</button>
            <button className="btn btn-sm" disabled={!selectedFunds.length} onClick={() => { selectedFunds.forEach((id) => actions.addHolding(id)); toast(`${selectedFunds.length} added to Portfolio Lab`, "pos"); }}><FlaskConical size={12} />Add to portfolio</button>
            <button className="btn btn-sm" disabled={!selectedFunds.length} onClick={() => { selectedFunds.forEach((id) => !watch.includes(id) && actions.toggleWatch(id)); toast("Added to watchlist", "pos"); }}><Star size={12} />Watch</button>
            <button className="btn btn-sm" onClick={() => exportRows(selectedRows, `gift-selection-${selectedRows.length}.csv`)}><Download size={12} />Export selected</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setSel({})}>Clear selection</button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className={cx("dt", pad)}>
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h) => {
                    const sorted = h.column.getIsSorted();
                    const right = ["aum", "minimum", "r1y", "risk"].includes(h.column.id);
                    return (
                      <th key={h.id} className={cx(right && "text-right", h.column.id === "select" && "w-9")} aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"}>
                        {h.column.getCanSort() ? (
                          <button className={cx("inline-flex items-center gap-1 uppercase hover:text-fg", sorted && "text-fg")} onClick={h.column.getToggleSortingHandler()}>
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            {sorted === "asc" ? <ArrowUp size={11} /> : sorted === "desc" ? <ArrowDown size={11} /> : null}
                          </button>
                        ) : flexRender(h.column.columnDef.header, h.getContext())}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className={cx(row.getIsSelected() && "[&>td]:bg-accent/5", row.original.f && "cursor-pointer")}
                  onClick={(e) => { if (row.original.f && !(e.target as HTMLElement).closest("button,a")) go(`fund-${row.original.f.id}`); }}>
                  {row.getVisibleCells().map((c) => (
                    <td key={c.id} className={cx(["aum", "minimum", "r1y", "risk"].includes(c.column.id) && "text-right")}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && (
            <Empty icon={<Search size={22} />} title="No schemes match these filters" action={<button className="btn" onClick={() => setF(EMPTY_FILTERS)}>Clear filters</button>}>
              Filters on researched fields (asset class, minimum, 1Y return) exclude register-only schemes, which publish none of them.
            </Empty>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-line text-xs text-mute">
          <span><span className="num text-fg">{rows.length}</span> of <span className="num">{ROWS.length}</span> schemes · <span className="num">{rows.filter((r) => r.f).length}</span> researched · M = master fund figure, U = underlying fund</span>
          <div className="flex items-center gap-2">
            <select className="input h-7 w-auto text-xs" value={table.getState().pagination.pageSize} onChange={(e) => table.setPageSize(+e.target.value)} aria-label="Rows per page">
              {[25, 50, 100, 250].map((n) => <option key={n} value={n}>{n} / page</option>)}
            </select>
            <span className="num">Page {table.getState().pagination.pageIndex + 1} of {Math.max(1, table.getPageCount())}</span>
            <button className="btn btn-sm btn-icon" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()} aria-label="Previous page"><ChevronLeft size={14} /></button>
            <button className="btn btn-sm btn-icon" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()} aria-label="Next page"><ChevronRight size={14} /></button>
          </div>
        </div>
      </div>
      <NameDialog open={saveOpen} onClose={() => setSaveOpen(false)} title="Save filter view" initial={F.category.length ? `${F.category.join(", ")} view` : "My view"} onSave={(n) => { actions.saveFilter(n, F); toast(`Saved “${n}”`, "pos"); }} />
    </Page>
  );
}
