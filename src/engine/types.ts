export type CriterionKey = "ret" | "cost" | "tax" | "acc" | "mgr" | "fit";

export interface Criterion {
  key: CriterionKey;
  label: string;
  short: string;
  definition: string;
}

export type Weights = Record<CriterionKey, number>;

export interface Source {
  field: string;
  ref: string;
}

export interface Fund {
  id: string;
  name: string;
  manager: string;
  fme: string;
  category: string;
  strategy: string;
  geography: string;
  /** "resident": open to resident Indians via LRS / OPI. "offshore": NRI or offshore vehicles only. */
  eligibility: "resident" | "offshore";
  retailEligible: boolean;
  status: string;
  openToNewMoney: boolean;
  minTicket: string;
  feesText: string;
  liquidityText: string;
  performanceText: string;
  terAllIn: number | null;
  terBasis: string;
  minUSD: number | null;
  ret6m: number | null;
  retSI: number | null;
  siStart: string | null;
  ret1y: number | null;
  vol: number | null;
  aumUSDm: number | null;
  liquidity: string;
  lockin: string;
  exitLoad: string;
  inception: string;
  benchmark: string;
  taxNote: string;
  scores: { ret: number; cost: number; tax: number; acc: number; mgr: number; fitRetail: number; fitInstitutional: number };
  rationale: Record<"ret" | "cost" | "tax" | "acc" | "mgr" | "fit", string>;
  dataGaps: string;
  sources: Source[];
}

export interface Dataset {
  asOf: string;
  methodologyVersion: string;
  universe: { registerEntries: number; researched: number; retailSchemes: number };
  funds: Fund[];
}

export type MandateId = "retail" | "fo-resident" | "fo-offshore" | "fo-all";

export interface Mandate {
  id: MandateId;
  label: string;
  investor: string;
  description: string;
  fitBasis: "retail" | "institutional";
  defaultWeights: Weights;
  include: (f: Fund) => boolean;
}

export interface RankedFund {
  fund: Fund;
  rank: number;
  composite: number;
  /** Weighted contribution of each criterion to the composite (sums to composite). */
  contributions: Weights;
  gapToLeader: number;
  eligibleForPick: boolean;
}
