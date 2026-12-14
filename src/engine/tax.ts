/**
 * After-tax value of the same S&P 500 exposure held three ways by a resident Indian under LRS.
 * Simplified annual model; broker/FX spreads and TCS (identical across routes, creditable) are excluded.
 */
export interface TaxInputs {
  amount: number;
  years: number;
  priceReturn: number; // decimal
  dividendYield: number; // decimal
  marginalRate: number; // decimal, investor's slab incl. surcharge and cess
}

export interface RouteResult {
  id: "gift" | "us-etf" | "ucits";
  label: string;
  grossValue: number;
  costBasis: number;
  tax: number;
  afterTax: number;
  estateTaxExposure: number;
}

export const ASSUMPTIONS = {
  giftAllInFee: 0.0042, // 0.35% fund TER + ~0.07% underlying UCITS ETF
  usEtfFee: 0.0003,
  ucitsFee: 0.0007,
  usWithholdingOnUcits: 0.15,
  fundLevelLTCG: 0.1495, // 12.5% + max 15% surcharge + 4% cess
  fundLevelSTCG: 0.4274,
  directLTCG: 0.1495,
  longTermAfterYears: 2,
  usEstateExemption: 60000,
  usEstateRate: 0.4,
};

function grow(amount: number, years: number, netGrowth: number, reinvestedYield: number) {
  let v = amount, basis = amount;
  for (let i = 0; i < years; i++) {
    basis += v * reinvestedYield;
    v *= 1 + netGrowth;
  }
  return { v, basis };
}

export function compareRoutes(i: TaxInputs): RouteResult[] {
  const A = ASSUMPTIONS;
  const lt = i.years > A.longTermAfterYears;
  const d = i.dividendYield, p = i.priceReturn, t = i.marginalRate;
  const mk = (id: RouteResult["id"], label: string, g: { v: number; basis: number }, rate: number, estate: boolean): RouteResult => {
    const tax = Math.max(0, g.v - g.basis) * rate;
    return { id, label, grossValue: g.v, costBasis: g.basis, tax, afterTax: g.v - tax, estateTaxExposure: estate ? Math.max(0, g.v - A.usEstateExemption) * A.usEstateRate : 0 };
  };
  const gift = grow(i.amount, i.years, p + d * (1 - A.usWithholdingOnUcits) - A.giftAllInFee, 0);
  const us = grow(i.amount, i.years, p + d * (1 - t) - A.usEtfFee, d * (1 - t));
  const uc = grow(i.amount, i.years, p + d * (1 - A.usWithholdingOnUcits) - A.ucitsFee, 0);
  return [
    mk("gift", "GIFT fund (PPFAS IFSC S&P 500 FoF)", gift, lt ? A.fundLevelLTCG : A.fundLevelSTCG, false),
    mk("us-etf", "Direct US-listed ETF", us, lt ? A.directLTCG : t, true),
    mk("ucits", "Direct Irish UCITS ETF", uc, lt ? A.directLTCG : t, false),
  ];
}
