import type { Criterion, CriterionKey, Fund, Mandate } from "./types";

export const CRITERIA: Criterion[] = [
  { key: "ret", label: "Returns & track record", short: "Returns", definition: "USD return over the common 6-month window and since launch, adjusted for the length of the fund's or underlying strategy's record. Less than 6 months of history caps the score near 5." },
  { key: "cost", label: "Cost", short: "Cost", definition: "All-in expense ratio including the underlying fund, less a penalty for exit loads. Unpublished fees score a neutral 5 and are flagged as a data gap." },
  { key: "tax", label: "Tax efficiency", short: "Tax", definition: "Residents: fund-level tax drag (LTCG 14.95% after 24 months, STCG 42.74%), US estate-tax exposure and dividend withholding. Non-residents: specified-fund exemptions and Cat I/II pass-through." },
  { key: "acc", label: "Access & liquidity", short: "Access", definition: "Minimum ticket relative to the LRS limit, dealing frequency, lock-in and exit-load window." },
  { key: "mgr", label: "Manager quality", short: "Manager", definition: "Franchise and AUM, the underlying manager's record, and the completeness of public disclosure." },
  { key: "fit", label: "Portfolio fit", short: "Fit", definition: "Retail: diversification for an India-heavy portfolio. Institutional: also the edge over replicating the exposure directly (e.g. an Irish UCITS ETF at 0.07%)." },
];

export const CRITERION_KEYS: CriterionKey[] = CRITERIA.map((c) => c.key);

export function criterionScore(f: Fund, key: CriterionKey, m: Mandate): number {
  if (key === "fit") return m.fitBasis === "retail" ? f.scores.fitRetail : f.scores.fitInstitutional;
  return f.scores[key];
}
