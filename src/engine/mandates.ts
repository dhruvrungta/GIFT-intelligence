import type { Mandate, MandateId, Weights } from "./types";

const RETAIL: Weights = { ret: 25, cost: 25, tax: 15, acc: 20, mgr: 10, fit: 5 };
const INSTITUTIONAL: Weights = { ret: 25, cost: 10, tax: 15, acc: 5, mgr: 25, fit: 20 };

export const MANDATES: Mandate[] = [
  {
    id: "retail",
    label: "Retail · resident (LRS)",
    investor: "Resident individual investing through the Liberalised Remittance Scheme",
    description: "USD 250,000 per person per financial year. Retail schemes and outbound funds that accept resident Indians only.",
    fitBasis: "retail",
    defaultWeights: RETAIL,
    include: (f) => f.retailEligible,
  },
  {
    id: "fo-resident",
    label: "Family office · resident capital",
    investor: "Indian family office deploying resident capital (members' LRS, entity OPI)",
    description: "All outbound schemes open to resident Indians, including restricted (Cat III) schemes with USD 150,000 minimums.",
    fitBasis: "institutional",
    defaultWeights: INSTITUTIONAL,
    include: (f) => f.eligibility === "resident",
  },
  {
    id: "fo-offshore",
    label: "Family office · NRI / offshore capital",
    investor: "NRI family members or an offshore holding vehicle",
    description: "India-investing GIFT feeders, absolute-return Cat III funds and Cat I/II private-market funds that exclude resident Indians.",
    fitBasis: "institutional",
    defaultWeights: INSTITUTIONAL,
    include: (f) => f.eligibility === "offshore",
  },
  {
    id: "fo-all",
    label: "Family office · all capital",
    investor: "Family office with both resident and offshore pools",
    description: "Every scored fund. Eligibility differs by pool; check the eligibility column before acting.",
    fitBasis: "institutional",
    defaultWeights: INSTITUTIONAL,
    include: () => true,
  },
];

export function getMandate(id: MandateId): Mandate {
  const m = MANDATES.find((x) => x.id === id);
  if (!m) throw new Error(`Unknown mandate ${id}`);
  return m;
}

export const WEIGHT_PRESETS: { id: string; label: string; weights: (m: Mandate) => Weights }[] = [
  { id: "mandate", label: "Mandate default", weights: (m) => ({ ...m.defaultWeights }) },
  { id: "equal", label: "Equal weight", weights: () => ({ ret: 1, cost: 1, tax: 1, acc: 1, mgr: 1, fit: 1 }) },
  { id: "cost", label: "Cost-led", weights: () => ({ ret: 15, cost: 40, tax: 20, acc: 10, mgr: 10, fit: 5 }) },
  { id: "perf", label: "Performance-led", weights: () => ({ ret: 45, cost: 10, tax: 10, acc: 5, mgr: 20, fit: 10 }) },
];
