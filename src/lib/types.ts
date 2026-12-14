// Shape of src/data/dataset.json, produced by scripts/build_dataset.py.
// Every nullable field is null because the value was not publicly available, never because it was zero.

export type Verification = "verified" | "unverified" | "stale" | "na";
export type SourceKind = "primary" | "regulator" | "secondary" | "press" | "none";

export interface Scheme {
  sr: string;
  name: string;
  category: string;
  categoryShort: string;
  retail: boolean;
  research: "Researched" | "Register data only";
  fundId: string | null;
  manager: string | null;
  strategy: string | null;
  assetClass: string | null;
  geography: string | null;
  currency: string | null;
  inception: string | null;
  status: string | null;
  website: string | null;
  source: string | null;
  inRegister: boolean;
}

export interface Fme {
  sr: string;
  name: string;
  type: string;
  entity: string;
  retail: boolean;
  schemes: string[];
  source: string;
  date: string | null;
}

export interface Perf {
  r1w: number | null; r1m: number | null; r3m: number | null; r6m: number | null;
  ytd: number | null; r1y: number | null; rsi: number | null; vol1y: number | null; volsi: number | null;
  asOf: string | null; shareClass: string | null; source: string | null;
}

export interface Fund {
  id: string;
  name: string;
  registerName?: string;
  registerSr?: string;
  fme: string | null;
  sponsor: string | null;
  website: string | null;
  regNo: string | null;
  category: string;
  categoryShort: string;
  structure: string | null;
  strategy: string | null;
  assetClass: string | null;
  assetBucket: string;
  geography: string | null;
  regions: string[];
  currency: string | null;
  currencyText: string | null;
  inception: string | null;
  inceptionDate: string | null;
  status: string | null;
  retail: boolean;
  residentAccess: "yes" | "no" | "not stated";
  nav: { text: string | null; value: number | null; date: string | null; source: string | null; status: Verification };
  aum: { text: string | null; usdM: number | null; date: string | null; source: string | null; status: Verification; isMaster: boolean };
  benchmark: string | null;
  perf: Perf;
  perfText: { r1: string | null; r3: string | null; r5: string | null; si: string | null; asOf: string | null; note: string | null };
  perfBasis: "master" | "underlying" | null;
  holdings: { top: string | null; allocation: string | null; sector: string | null; geography: string | null; source: string | null; concentration: string | null };
  fees: { ter: string | null; mgmt: string | null; perf: string | null; hurdle: string | null; hwm: string | null; source: string | null; status: Verification; terAllIn: number | null; terBasis: string | null };
  eligibility: { retail: string | null; investors: string | null; accredited: string | null; minimum: string | null; minUSD: number | null; minBasis?: string; subscription: string | null; redemption: string | null; lockin: string | null; exit: string | null; source: string | null; status: Verification };
  tax: { framework: string | null; note: string | null; resident: string | null; fema: string | null; restrictions: string | null; source: string | null };
  observed: string;
  documents: string[];
  scores: Record<string, number> | null;
  rationale: Record<string, string> | null;
  liquidity: string | null;
  dataGaps: { fields: string | null; note: string | null } | null;
  quality: { score: number; have: string[]; missing: string[] };
}

export interface NavSeries {
  fund: string;
  source: string | null;
  classes: Record<string, [string, number][]>;
}

export interface Doc {
  id: string;
  title: string;
  url: string | null;
  funds: string[];
  type: string;
  sourceKind: SourceKind;
  published: string | null;
  retrieved: string;
  verification: "verified" | "unverified";
  lastReviewed: string;
  usedFor: string | null;
  page: number | null;
  registerType?: string;
  dateText?: string;
}

export interface Update { kind: "NAV" | "AUM" | "Document" | "Regulatory"; fundId: string | null; date: string; text: string; source: string | null }

export interface Dataset {
  meta: {
    asOf: string; built: string; staleDays: number; registerUrl: string; registerObserved: string;
    registerTotal: number; registerBreakdown: Record<string, number>; readme: [string | null, string | null][];
    fxSource: { name: string; url: string; latest: string | null };
    spxSource: { name: string; url: string; latest: string | null; note: string };
  };
  schemes: Scheme[];
  fmes: Fme[];
  funds: Fund[];
  nav: Record<string, NavSeries>;
  navPoints: { fundId: string | null; fund: string; date: string | null; nav: number | null; source: string | null; type: string | null }[];
  fx: [string, number][];
  spx: [string, number][];
  documents: Doc[];
  taxRules: { Topic: string; Rule: string; "Applies to": string; Source: string }[];
  gaps: Record<string, string | null>[];
  timeline: { fundId: string; name: string; date: string; category: string }[];
  updates: Update[];
  register: { sr: string; name: string; subcat: string }[];
}
