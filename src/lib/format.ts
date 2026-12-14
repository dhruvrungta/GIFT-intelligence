const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const isNA = (v: unknown) =>
  v === null || v === undefined || (typeof v === "number" && !isFinite(v)) ||
  (typeof v === "string" && /^(|-|n\/a|na|not publicly available.*|not available)$/i.test(v.trim()));

/** "2026-12-09" -> "09 Dec 2026"; "2026-12" -> "Dec 2026". */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "N/A";
  const [y, m, d] = iso.split("-");
  if (!m) return y;
  return d ? `${d} ${MON[+m - 1]} ${y}` : `${MON[+m - 1]} ${y}`;
}

export function fmtNum(v: number | null | undefined, dp = 2): string {
  if (v === null || v === undefined || !isFinite(v)) return "N/A";
  return v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

export function fmtPct(v: number | null | undefined, dp = 2, sign = true): string {
  if (v === null || v === undefined || !isFinite(v)) return "N/A";
  return `${sign && v > 0 ? "+" : ""}${v.toFixed(dp)}%`;
}

export function fmtUsdM(v: number | null | undefined): string {
  if (v === null || v === undefined) return "N/A";
  if (v >= 1000) return `$${(v / 1000).toFixed(2)}bn`;
  return `$${v.toFixed(v < 10 ? 2 : 1)}m`;
}

export function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined) return "N/A";
  if (v >= 1e6) return `$${(v / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })}m`;
  return `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

export const tone = (v: number | null | undefined) =>
  v === null || v === undefined ? "text-faint" : v > 0 ? "text-pos" : v < 0 ? "text-neg" : "text-fg";

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** Only https links from data are ever rendered as links. */
export const safeUrl = (u: string | null | undefined) => (u && /^https:\/\//i.test(u) ? u : null);

export const host = (u: string | null | undefined) => {
  try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; }
};

export const firstUrl = (t: string | null | undefined) => (t ? (t.match(/https:\/\/[^\s;,)]+/) || [null])[0] : null);

export const truncate = (s: string | null | undefined, n: number) => (!s ? "" : s.length > n ? s.slice(0, n - 1) + "…" : s);
