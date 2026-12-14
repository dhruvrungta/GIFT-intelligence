import { CRITERION_KEYS, criterionScore } from "./criteria";
import type { Fund, Mandate, RankedFund, Weights } from "./types";

export function totalWeight(w: Weights): number {
  return CRITERION_KEYS.reduce((a, k) => a + Math.max(0, w[k]), 0);
}

/** Weights normalised to sum to 1. All-zero weights fall back to equal weighting. */
export function normalise(w: Weights): Weights {
  const t = totalWeight(w);
  const out = {} as Weights;
  for (const k of CRITERION_KEYS) out[k] = t > 0 ? Math.max(0, w[k]) / t : 1 / CRITERION_KEYS.length;
  return out;
}

export function composite(f: Fund, w: Weights, m: Mandate): number {
  const n = normalise(w);
  return CRITERION_KEYS.reduce((a, k) => a + criterionScore(f, k, m) * n[k], 0);
}

export interface RankOptions {
  openOnly: boolean;
}

/** Ranks the mandate's universe. Funds closed to new money stay in the list but cannot be the pick when openOnly is set. */
export function rankFunds(funds: Fund[], w: Weights, m: Mandate, opts: RankOptions): RankedFund[] {
  const n = normalise(w);
  const rows = funds.filter(m.include).map((fund) => {
    const contributions = {} as Weights;
    let c = 0;
    for (const k of CRITERION_KEYS) {
      contributions[k] = criterionScore(fund, k, m) * n[k];
      c += contributions[k];
    }
    return { fund, composite: c, contributions, eligibleForPick: !opts.openOnly || fund.openToNewMoney };
  });
  rows.sort((a, b) => b.composite - a.composite || a.fund.name.localeCompare(b.fund.name));
  const leader = rows.find((r) => r.eligibleForPick)?.composite ?? rows[0]?.composite ?? 0;
  return rows.map((r, i) => ({ ...r, rank: i + 1, gapToLeader: r.composite - leader }));
}

export function pick(ranked: RankedFund[]): RankedFund | undefined {
  return ranked.find((r) => r.eligibleForPick);
}
