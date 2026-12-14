import raw from "../data/dataset.json";
import type { Dataset, Doc, Fund, Scheme } from "./types";

export const DATA = raw as unknown as Dataset;
export const META = DATA.meta;

export const FUNDS: Fund[] = DATA.funds;
export const FUND_BY_ID: Record<string, Fund> = Object.fromEntries(FUNDS.map((f) => [f.id, f]));
export const DOC_BY_ID: Record<string, Doc> = Object.fromEntries(DATA.documents.map((d) => [d.id, d]));
export const SCHEMES: Scheme[] = DATA.schemes;

/** Stable id for a universe row: researched rows use the fund id, others the register serial. */
export const schemeKey = (s: Scheme) => s.fundId ?? `sr-${s.sr}`;

export const docsForFund = (id: string): Doc[] =>
  (FUND_BY_ID[id]?.documents ?? []).map((d) => DOC_BY_ID[d]).filter(Boolean);

/** Daily NAV for a fund (Direct class preferred), or null when no series was collected. */
export function navSeries(id: string): { cls: string; points: [string, number][]; source: string | null } | null {
  const s = DATA.nav[id];
  if (!s) return null;
  const cls = s.classes.Direct ? "Direct" : Object.keys(s.classes)[0];
  return { cls, points: s.classes[cls], source: s.source };
}

/** Funds need this many daily observations before risk statistics are computed. */
export const MIN_OBS = 60;
export const hasRiskSeries = (id: string) => (navSeries(id)?.points.length ?? 0) >= MIN_OBS;

export const fxSeries = DATA.fx;
/** Latest USD/INR fixing on or before `date`. */
export function fxOn(date: string): number | null {
  let lo = 0, hi = fxSeries.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (fxSeries[mid][0] <= date) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans >= 0 ? fxSeries[ans][1] : null;
}

export const REGION_LABEL: Record<string, string> = {
  india: "India", us: "United States", global: "Global (developed)", em: "Emerging markets", china: "Greater China",
  japan: "Japan", other: "Other", unknown: "Not disclosed",
};

export const CATEGORY_ORDER = ["Retail scheme", "Cat I AIF", "Cat II AIF", "Cat III AIF", "Angel fund"];
