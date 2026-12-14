// AI Research Analyst: Claude answers only from page tools that return dataset records with source ids.
import { DATA, docsForFund, FUND_BY_ID, FUNDS, META, navSeries } from "./data";
import { getSample } from "./platform";
import type { ChatCitation, ChatMsg } from "./store";

export type Citation = ChatCitation;

export const RULES = DATA.taxRules.map((r, i) => ({ id: `R${i + 1}`, ...r }));

export interface Upload { id: string; name: string; text: string }

/** Tracks every source id that a tool actually returned in this turn, with the excerpts returned. */
export class SourceLedger {
  map = new Map<string, Citation>();
  add(id: string, excerpt?: string) {
    let c = this.map.get(id);
    if (!c) {
      const d = DATA.documents.find((x) => x.id === id);
      const r = RULES.find((x) => x.id === id);
      if (d) c = { id, title: d.title, url: d.url, type: d.type, date: d.published, retrieved: d.retrieved, verification: d.verification, excerpts: [], page: "Not recorded" };
      else if (r) c = { id, title: r.Topic, url: (r.Source.match(/https:\/\/[^\s;,)]+/) || [null])[0], type: "Regulatory / tax rule", date: null, retrieved: META.asOf, verification: "verified", excerpts: [], page: "Not recorded" };
      else return;
      this.map.set(id, c);
    }
    if (excerpt && !c.excerpts.includes(excerpt) && c.excerpts.length < 6) c.excerpts.push(excerpt.slice(0, 320));
  }
}

const docIdFor = (fundId: string, src: string | null | undefined): string | null => {
  if (!src) return null;
  const url = (src.match(/https:\/\/[^\s;,)]+/) || [])[0];
  const docs = docsForFund(fundId);
  if (url) { const d = docs.find((x) => x.url === url.replace(/\.$/, "")); if (d) return d.id; }
  return docs.find((d) => d.type === "Regulatory register")?.id ?? null;
};

function fundRecord(id: string, ledger: SourceLedger) {
  const f = FUND_BY_ID[id];
  if (!f) return { error: `No researched fund with id ${id}. Use search_funds first.` };
  const reg = docsForFund(id).find((d) => d.type === "Regulatory register")?.id ?? null;
  const field = (label: string, value: string | number | null | undefined, src: string | null | undefined, date?: string | null) => {
    const sid = docIdFor(id, src) ?? reg;
    const v = value === null || value === undefined || value === "" ? "N/A (not publicly available)" : value;
    if (sid) ledger.add(sid, `${f.name} — ${label}: ${v}${date ? ` (${date})` : ""}`);
    return { value: v, date: date ?? null, source_id: sid, verification: undefined as string | undefined };
  };
  const s = navSeries(id);
  const rec = {
    id: f.id, name: f.name, manager: f.fme, category: field("IFSCA category", f.category, null),
    strategy: field("Strategy", f.strategy, f.website), benchmark: field("Benchmark", f.benchmark, f.website), structure: field("Structure", f.structure, f.website),
    currency: f.currency, inception: field("Inception", f.inception, f.website), status: f.status,
    nav: { ...field("NAV", f.nav.text, f.nav.source, f.nav.date), verification: f.nav.status },
    aum: { ...field("AUM", f.aum.text, f.aum.source, f.aum.date), verification: f.aum.status, note: f.aum.isMaster ? "master/programme figure, not the GIFT vehicle" : null },
    ter: { ...field("TER", f.fees.ter, f.fees.source), verification: f.fees.status },
    management_fee: field("Management fee", f.fees.mgmt, f.fees.source), performance_fee: field("Performance fee", f.fees.perf, f.fees.source),
    all_in_cost_estimate_pct: f.fees.terAllIn, all_in_cost_basis: f.fees.terBasis ? `${f.fees.terBasis} (model estimate, not disclosed)` : null,
    minimum: field("Minimum investment", f.eligibility.minimum, f.eligibility.source), eligible_investors: field("Eligible investors", f.eligibility.investors, f.eligibility.source),
    accredited: field("Accredited requirement", f.eligibility.accredited, f.eligibility.source),
    resident_indian_access: f.residentAccess,
    dealing: field("Dealing", `subscription ${f.eligibility.subscription ?? "N/A"}; redemption ${f.eligibility.redemption ?? "N/A"}`, f.eligibility.source),
    lockin: field("Lock-in", f.eligibility.lockin, f.eligibility.source), exit_load: field("Exit load", f.eligibility.exit, f.eligibility.source),
    tax_note: field("Fund-level tax", f.tax.note, f.tax.source),
    reported_returns_secondary: f.perf.source ? { ...f.perf, source_id: docIdFor(id, "https://giftcityfunds.co.in/") ?? DATA.documents.find((d) => (d.url ?? "").includes("giftcityfunds"))?.id ?? null } : "N/A",
    published_track_record: { ...field("Track record", [f.perfText.r1 && `1Y ${f.perfText.r1}`, f.perfText.r3 && `3Y ${f.perfText.r3}`, f.perfText.si && `SI ${f.perfText.si}`].filter(Boolean).join("; ") || null, f.website, f.perfText.asOf), basis: f.perfBasis ?? "fund" },
    top_holdings: field("Top holdings", f.holdings.top, f.holdings.source), sector: field("Sector allocation", f.holdings.sector, f.holdings.source),
    daily_nav_series: s ? `${s.points.length} observations ${s.points[0][0]} to ${s.points[s.points.length - 1][0]}` : "none",
    missing_fields: f.quality.missing,
  };
  if (rec.reported_returns_secondary !== "N/A" && (rec.reported_returns_secondary as { source_id: string | null }).source_id) {
    const sid = (rec.reported_returns_secondary as { source_id: string }).source_id;
    ledger.add(sid, `${f.name} — reported returns (${f.perf.shareClass}, as of ${f.perf.asOf}): 1M ${f.perf.r1m}%, 3M ${f.perf.r3m}%, 6M ${f.perf.r6m}%, 1Y ${f.perf.r1y ?? "N/A"}%, SI ${f.perf.rsi}%`);
  }
  return rec;
}

export function makeTools(ledger: SourceLedger, uploads: Upload[]) {
  return [
    {
      name: "search_funds",
      description: "Search the 75 researched GIFT IFSC funds by keyword (name, manager, strategy, geography, asset class). Returns ids and headline facts. Empty query lists all.",
      inputSchema: { type: "object", properties: { query: { type: "string" }, retail_only: { type: "boolean" }, resident_access_only: { type: "boolean" } } },
      execute: async (inp: { query?: string; retail_only?: boolean; resident_access_only?: boolean }) => {
        const words = (inp.query ?? "").toLowerCase().split(/\s+/).filter((w) => w.length > 1);
        const res = FUNDS.filter((f) => {
          if (inp.retail_only && !f.retail) return false;
          if (inp.resident_access_only && f.residentAccess !== "yes") return false;
          const hay = `${f.name} ${f.fme} ${f.strategy} ${f.geography} ${f.assetClass} ${f.category} ${f.benchmark}`.toLowerCase();
          return !words.length || words.some((w) => hay.includes(w));
        }).slice(0, 25).map((f) => ({ id: f.id, name: f.name, category: f.categoryShort, manager: f.fme, asset: f.assetBucket, geography: f.geography, min_usd: f.eligibility.minUSD, resident_access: f.residentAccess, has_nav_series: !!navSeries(f.id) }));
        return { count: res.length, funds: res, note: "Use get_fund for sourced details before stating any figure." };
      },
    },
    {
      name: "get_fund",
      description: "Get the sourced record of one researched fund by id. Each field carries a source_id (cite it as [D###]) and value N/A when not public.",
      inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      execute: async (inp: { id: string }) => fundRecord(inp.id, ledger),
    },
    {
      name: "get_documents",
      description: "List the source documents recorded for a fund, with ids, type, URL, publication and retrieval dates. Page numbers were not recorded.",
      inputSchema: { type: "object", properties: { fund_id: { type: "string" } }, required: ["fund_id"] },
      execute: async (inp: { fund_id: string }) => {
        const docs = docsForFund(inp.fund_id);
        docs.forEach((d) => ledger.add(d.id, `Document listed for ${FUND_BY_ID[inp.fund_id]?.name}: ${d.title}`));
        return docs.map((d) => ({ id: d.id, title: d.title, type: d.type, url: d.url, published: d.published ?? "not recorded", retrieved: d.retrieved, verification: d.verification, page: "not recorded" }));
      },
    },
    {
      name: "get_rules",
      description: "Regulatory and tax rules that apply across GIFT IFSC funds (LRS, TCS, minimum tickets, fund-level tax, accredited investors). Cite as [R#].",
      inputSchema: { type: "object", properties: { topic: { type: "string" } } },
      execute: async (inp: { topic?: string }) => {
        const t = (inp.topic ?? "").toLowerCase();
        const rs = RULES.filter((r) => !t || `${r.Topic} ${r.Rule} ${r["Applies to"]}`.toLowerCase().split(/\W+/).some((w) => t.includes(w) && w.length > 3));
        const out = rs.length ? rs : RULES;
        out.forEach((r) => ledger.add(r.id, `${r.Topic}: ${r.Rule}`));
        return out.map((r) => ({ id: r.id, topic: r.Topic, rule: r.Rule, applies_to: r["Applies to"], source: r.Source }));
      },
    },
    {
      name: "get_market_stats",
      description: "IFSCA register counts by category (observed 11 Dec 2026) and research coverage.",
      inputSchema: { type: "object", properties: {} },
      execute: async () => {
        const reg = DATA.documents.find((d) => d.type === "Regulatory register");
        if (reg) ledger.add(reg.id, `IFSCA register snapshot ${META.registerObserved}: ${JSON.stringify(META.registerBreakdown)}`);
        return { source_id: reg?.id, observed: META.registerObserved, breakdown: META.registerBreakdown, researched_funds: FUNDS.length };
      },
    },
    ...(uploads.length ? [{
      name: "read_upload",
      description: "Read a document the user uploaded in this session. Cite as [U#].",
      inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      execute: async (inp: { id: string }) => {
        const u = uploads.find((x) => x.id === inp.id);
        if (!u) return { error: "No such upload" };
        return { id: u.id, name: u.name, text: u.text.slice(0, 30000), truncated: u.text.length > 30000 };
      },
    }] : []),
  ];
}

export const SYSTEM = (selected: string[], uploads: Upload[]) => `You are the research analyst inside GIFT Intelligence, a platform for GIFT City (IFSC) funds. Today is ${new Date().toISOString().slice(0, 10)}; the dataset snapshot is ${META.asOf}.
Rules you must follow:
- Use the tools for every fact. Never use outside knowledge for fund facts, figures, fees, eligibility, returns or regulation.
- After every factual sentence, cite the source ids returned by the tools in square brackets, e.g. [D014] or [R3]${uploads.length ? " or [U1]" : ""}. Only cite ids that a tool returned in this conversation. Never invent an id, URL, page number or date.
- If a value is N/A or a tool returns nothing, say plainly that the information is not publicly available in the dataset. Do not estimate.
- Label secondary-source ("unverified") figures and master/underlying-fund returns as such.
- Do not call any fund universally better. Compare on specific metrics and note the investor type it suits.
- Page numbers were not recorded; refer to the document as a whole.
- Write concise prose and short bullet lists in plain text (you may use **bold** and "- " bullets). No tables. Under 300 words unless asked.
${selected.length ? `The user selected these funds as context (ids): ${selected.join(", ")}.` : ""}
${uploads.length ? `User uploads available: ${uploads.map((u) => `${u.id} = ${u.name}`).join("; ")}.` : ""}`;

export async function ask(history: ChatMsg[], selected: string[], uploads: Upload[], onText: (t: string) => void, signal: AbortSignal) {
  const sample = await Promise.race([getSample(), new Promise<null>((r) => setTimeout(() => r(null), 8000))]);
  if (!sample) throw Object.assign(new Error("unavailable"), { code: "unavailable" });
  const ledger = new SourceLedger();
  uploads.forEach((u) => ledger.map.set(u.id, { id: u.id, title: u.name, url: null, type: "User upload", date: null, retrieved: new Date().toISOString().slice(0, 10), verification: "user-provided", excerpts: [u.text.slice(0, 280)], page: "n/a" }));
  const msgs = [
    { role: "user" as const, content: SYSTEM(selected, uploads) + "\n\nAcknowledge silently and wait for the question." },
    { role: "assistant" as const, content: "Understood. I will answer only from tool results and cite every fact." },
    ...history.map((m) => ({ role: m.role, content: m.content })),
  ];
  const res = await sample(msgs, { tools: makeTools(ledger, uploads), signal, cache: false, modelTier: "default", onText: ({ text }: { text: string }) => onText(text) });
  const text = res.text;
  const cited = [...new Set([...text.matchAll(/\[((?:D\d{3}|R\d+|U\d+)(?:\s*,\s*(?:D\d{3}|R\d+|U\d+))*)\]/g)].flatMap((m) => m[1].split(/\s*,\s*/)))];
  const valid = cited.filter((c) => ledger.map.has(c));
  const invalid = cited.filter((c) => !ledger.map.has(c));
  return { text, sources: valid, invalid, ledger: [...ledger.map.values()] };
}

export const SUGGESTED = [
  "Which GIFT funds can a resident Indian buy under LRS, and what are their minimums?",
  "Compare the fees of the US equity funds open to retail investors.",
  "What is the tax treatment of an outbound retail scheme for a resident Indian?",
  "Which researched funds publish holdings, and what are their top positions?",
  "Summarise what is publicly known about the Cat II private equity funds.",
  "What data is missing for the HDFC India feeder funds?",
];
