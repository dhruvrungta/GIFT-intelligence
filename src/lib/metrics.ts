// Pure statistics over observed NAV series. Nothing here fills gaps or extrapolates.

export type Pt = [string, number];

export const TRADING_DAYS = 252;

export function returns(pts: Pt[]): number[] {
  const r: number[] = [];
  for (let i = 1; i < pts.length; i++) r.push(pts[i][1] / pts[i - 1][1] - 1);
  return r;
}

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a: number[]) => {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};

export function annualVol(pts: Pt[]): number | null {
  const r = returns(pts);
  return r.length < 20 ? null : sd(r) * Math.sqrt(TRADING_DAYS) * 100;
}

export function totalReturn(pts: Pt[]): number | null {
  return pts.length < 2 ? null : (pts[pts.length - 1][1] / pts[0][1] - 1) * 100;
}

/** Annualised return; null for periods under one year (never annualise short records). */
export function annualised(pts: Pt[]): number | null {
  if (pts.length < 2) return null;
  const days = (Date.parse(pts[pts.length - 1][0]) - Date.parse(pts[0][0])) / 864e5;
  if (days < 365) return null;
  return ((pts[pts.length - 1][1] / pts[0][1]) ** (365 / days) - 1) * 100;
}

/** Sharpe ratio from daily returns, annualised. rf is an annual % rate. */
export function sharpe(pts: Pt[], rf = 0): number | null {
  const r = returns(pts);
  if (r.length < 20) return null;
  const ex = r.map((x) => x - rf / 100 / TRADING_DAYS);
  const s = sd(ex);
  return s === 0 ? null : (mean(ex) / s) * Math.sqrt(TRADING_DAYS);
}

export function sortino(pts: Pt[], rf = 0): number | null {
  const r = returns(pts);
  if (r.length < 20) return null;
  const ex = r.map((x) => x - rf / 100 / TRADING_DAYS);
  const dd = Math.sqrt(ex.reduce((s, x) => s + Math.min(0, x) ** 2, 0) / ex.length);
  return dd === 0 ? null : (mean(ex) / dd) * Math.sqrt(TRADING_DAYS);
}

export function drawdownSeries(pts: Pt[]): Pt[] {
  let peak = -Infinity;
  return pts.map(([d, v]) => {
    peak = Math.max(peak, v);
    return [d, (v / peak - 1) * 100];
  });
}

export function maxDrawdown(pts: Pt[]): { dd: number; peak: string; trough: string } | null {
  if (pts.length < 2) return null;
  let peak = pts[0];
  let best = { dd: 0, peak: pts[0][0], trough: pts[0][0] };
  for (const p of pts) {
    if (p[1] > peak[1]) peak = p;
    const dd = (p[1] / peak[1] - 1) * 100;
    if (dd < best.dd) best = { dd, peak: peak[0], trough: p[0] };
  }
  return best;
}

/** Rolling total return over `win` observations. */
export function rolling(pts: Pt[], win: number): Pt[] {
  const out: Pt[] = [];
  for (let i = win; i < pts.length; i++) out.push([pts[i][0], (pts[i][1] / pts[i - win][1] - 1) * 100]);
  return out;
}

/** Rebase to 100 at the first point. */
export function indexed(pts: Pt[]): Pt[] {
  if (!pts.length) return [];
  const b = pts[0][1];
  return pts.map(([d, v]) => [d, (v / b) * 100]);
}

/** Inner-join series on date: only dates present in every series survive. */
export function align(series: Pt[][]): { dates: string[]; values: number[][] } {
  if (!series.length) return { dates: [], values: [] };
  const maps = series.map((s) => new Map(s));
  const dates = series[0].map((p) => p[0]).filter((d) => maps.every((m) => m.has(d)));
  return { dates, values: maps.map((m) => dates.map((d) => m.get(d)!)) };
}

export function correlation(a: Pt[], b: Pt[]): { rho: number; n: number } | null {
  const { values } = align([a, b]);
  if (values[0].length < 21) return null;
  const ra = returns(values[0].map((v) => ["", v] as Pt));
  const rb = returns(values[1].map((v) => ["", v] as Pt));
  const ma = mean(ra), mb = mean(rb);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < ra.length; i++) {
    num += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - mb) ** 2;
  }
  return { rho: num / Math.sqrt(da * db), n: ra.length };
}

/** Calendar-month returns from a daily series. First and last months are flagged partial. */
export function monthly(pts: Pt[]): { month: string; ret: number; partial: boolean }[] {
  const ends = new Map<string, Pt>();
  for (const p of pts) ends.set(p[0].slice(0, 7), p);
  const months = [...ends.keys()];
  return months.map((m, i) => {
    const prev = i === 0 ? pts[0] : ends.get(months[i - 1])!;
    return { month: m, ret: (ends.get(m)![1] / prev[1] - 1) * 100, partial: i === 0 || i === months.length - 1 };
  });
}

/** Convert a USD NAV series to INR using the USD/INR fixing on or before each date. */
export function toInr(pts: Pt[], fxOn: (d: string) => number | null): Pt[] {
  const out: Pt[] = [];
  for (const [d, v] of pts) {
    const fx = fxOn(d);
    if (fx !== null) out.push([d, v * fx]);
  }
  return out;
}

/** Portfolio NAV from aligned constituent series and fixed weights (rebalanced daily). */
export function portfolioSeries(series: Pt[][], weights: number[]): Pt[] {
  const { dates, values } = align(series);
  if (dates.length < 2) return [];
  const wsum = weights.reduce((s, w) => s + w, 0) || 1;
  const w = weights.map((x) => x / wsum);
  const out: Pt[] = [[dates[0], 100]];
  for (let i = 1; i < dates.length; i++) {
    let r = 0;
    for (let k = 0; k < values.length; k++) r += w[k] * (values[k][i] / values[k][i - 1] - 1);
    out.push([dates[i], out[i - 1][1] * (1 + r)]);
  }
  return out;
}
