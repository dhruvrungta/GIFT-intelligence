import { CRITERION_KEYS, criterionScore } from "./criteria";
import { mulberry32 } from "./random";
import { normalise } from "./scoring";
import type { CriterionKey, Fund, Mandate, Weights } from "./types";

export interface MonteCarloRow {
  fund: Fund;
  winRate: number;
  medianRank: number;
  p10Rank: number;
  p90Rank: number;
}

export interface MonteCarloOptions {
  draws: number;
  /** Each weight is multiplied by U(1 - spread, 1 + spread). */
  spread: number;
  seed: number;
  openOnly: boolean;
}

function quantile(sorted: number[], q: number): number {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

export function monteCarlo(funds: Fund[], w: Weights, m: Mandate, o: MonteCarloOptions): MonteCarloRow[] {
  const universe = funds.filter(m.include);
  const pickable = universe.map((f) => !o.openOnly || f.openToNewMoney);
  const S = universe.map((f) => CRITERION_KEYS.map((k) => criterionScore(f, k, m)));
  const rnd = mulberry32(o.seed);
  const wins = new Array(universe.length).fill(0);
  const ranks: number[][] = universe.map(() => []);
  const idx = universe.map((_, i) => i);
  for (let d = 0; d < o.draws; d++) {
    const jw = {} as Weights;
    for (const k of CRITERION_KEYS) jw[k] = Math.max(0, w[k]) * (1 - o.spread + 2 * o.spread * rnd());
    const n = normalise(jw);
    const nv = CRITERION_KEYS.map((k) => n[k]);
    const sc = S.map((row) => row.reduce((a, s, j) => a + s * nv[j], 0));
    const order = [...idx].sort((a, b) => sc[b] - sc[a]);
    order.forEach((fi, r) => ranks[fi].push(r + 1));
    const winner = order.find((fi) => pickable[fi]);
    if (winner !== undefined) wins[winner]++;
  }
  return universe
    .map((fund, i) => {
      const r = ranks[i].sort((a, b) => a - b);
      return { fund, winRate: wins[i] / o.draws, medianRank: quantile(r, 0.5), p10Rank: quantile(r, 0.1), p90Rank: quantile(r, 0.9) };
    })
    .sort((a, b) => b.winRate - a.winRate || a.medianRank - b.medianRank);
}

export interface BreakEvenSegment {
  from: number;
  to: number;
  leaderId: string;
}

/**
 * One-at-a-time sensitivity: sweep a single criterion's weight from 0 to `max` with the
 * others held at their current values, and record which fund leads at each step.
 */
export function weightSweep(funds: Fund[], w: Weights, m: Mandate, key: CriterionKey, max: number, openOnly: boolean): BreakEvenSegment[] {
  const universe = funds.filter(m.include).filter((f) => !openOnly || f.openToNewMoney);
  const segs: BreakEvenSegment[] = [];
  for (let v = 0; v <= max; v++) {
    const n = normalise({ ...w, [key]: v });
    let best: Fund | undefined;
    let bs = -Infinity;
    for (const f of universe) {
      const s = CRITERION_KEYS.reduce((a, k) => a + criterionScore(f, k, m) * n[k], 0);
      if (s > bs) { bs = s; best = f; }
    }
    if (!best) continue;
    const last = segs[segs.length - 1];
    if (last && last.leaderId === best.id) last.to = v;
    else segs.push({ from: v, to: v, leaderId: best.id });
  }
  return segs;
}
