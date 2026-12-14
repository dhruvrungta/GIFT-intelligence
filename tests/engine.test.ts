import data from "../src/data/scored.json";
import { compareRoutes, composite, getMandate, monteCarlo, normalise, pick, rankFunds, weightSweep, CRITERION_KEYS } from "../src/engine";
import type { Dataset, Weights } from "../src/engine";

const D = data as unknown as Dataset;
const F = D.funds;
const retail = getMandate("retail");
const res = getMandate("fo-resident");
const off = getMandate("fo-offshore");

describe("dataset integrity", () => {
  it("has unique ids and every criterion scored within 0-10", () => {
    expect(new Set(F.map((f) => f.id)).size).toBe(F.length);
    for (const f of F) for (const v of Object.values(f.scores)) expect(v).toBeGreaterThanOrEqual(0), expect(v).toBeLessThanOrEqual(10);
  });
  it("gives every fund a rationale for every criterion and at least one source", () => {
    for (const f of F) {
      for (const k of CRITERION_KEYS) expect(f.rationale[k].length).toBeGreaterThan(5);
      expect(f.sources.length).toBeGreaterThan(0);
    }
  });
  it("partitions the universe by mandate", () => {
    expect(F.filter(retail.include)).toHaveLength(11);
    expect(F.filter(res.include)).toHaveLength(17);
    expect(F.filter(off.include)).toHaveLength(13);
    expect(F.filter(retail.include).every((f) => f.eligibility === "resident")).toBe(true);
  });
});

describe("scoring", () => {
  it("normalises weights and treats all-zero as equal weight", () => {
    const n = normalise({ ret: 1, cost: 1, tax: 0, acc: 0, mgr: 0, fit: 2 });
    expect(n.fit).toBeCloseTo(0.5);
    const z = normalise({ ret: 0, cost: 0, tax: 0, acc: 0, mgr: 0, fit: 0 });
    expect(z.ret).toBeCloseTo(1 / 6);
  });
  it("is invariant to weight scale", () => {
    const f = F[0];
    const w = retail.defaultWeights;
    const w10 = Object.fromEntries(Object.entries(w).map(([k, v]) => [k, v * 10])) as Weights;
    expect(composite(f, w, retail)).toBeCloseTo(composite(f, w10, retail), 10);
  });
  it("contributions sum to the composite", () => {
    for (const r of rankFunds(F, res.defaultWeights, res, { openOnly: true })) {
      expect(Object.values(r.contributions).reduce((a, b) => a + b, 0)).toBeCloseTo(r.composite, 10);
    }
  });
  it("reproduces the published picks", () => {
    expect(pick(rankFunds(F, retail.defaultWeights, retail, { openOnly: true }))?.fund.id).toBe("ppsp");
    expect(pick(rankFunds(F, res.defaultWeights, res, { openOnly: true }))?.fund.id).toBe("ppsp");
    expect(pick(rankFunds(F, off.defaultWeights, off, { openOnly: true }))?.fund.id).toBe("hflx");
    const r = rankFunds(F, retail.defaultWeights, retail, { openOnly: true });
    expect(r[0].composite).toBeCloseTo(8.35, 2);
  });
  it("never picks a fund closed to new money when openOnly is set", () => {
    const perfLed: Weights = { ret: 0, cost: 0, tax: 0, acc: 0, mgr: 1, fit: 1 };
    const p = pick(rankFunds(F, perfLed, off, { openOnly: true }));
    expect(p?.fund.openToNewMoney).toBe(true);
    const any = rankFunds(F, perfLed, off, { openOnly: false })[0];
    expect(any.fund.id).toBe("kdr");
  });
});

describe("sensitivity", () => {
  const o = { draws: 2000, spread: 0.5, seed: 7, openOnly: true };
  it("is deterministic for a seed and win rates sum to 1", () => {
    const a = monteCarlo(F, retail.defaultWeights, retail, o);
    const b = monteCarlo(F, retail.defaultWeights, retail, o);
    expect(a.map((x) => x.winRate)).toEqual(b.map((x) => x.winRate));
    expect(a.reduce((s, x) => s + x.winRate, 0)).toBeCloseTo(1, 10);
  });
  it("retail pick wins every draw; resident family-office pick is contested", () => {
    expect(monteCarlo(F, retail.defaultWeights, retail, o)[0]).toMatchObject({ winRate: 1 });
    const r = monteCarlo(F, res.defaultWeights, res, o);
    expect(r[0].fund.id).toBe("ppsp");
    expect(r[0].winRate).toBeGreaterThan(0.55);
    expect(r[0].winRate).toBeLessThan(0.8);
    expect(r[1].fund.id).toBe("bbus");
  });
  it("weight sweep covers the full range with contiguous segments", () => {
    const s = weightSweep(F, res.defaultWeights, res, "fit", 60, true);
    expect(s[0].from).toBe(0);
    expect(s[s.length - 1].to).toBe(60);
    for (let i = 1; i < s.length; i++) expect(s[i].from).toBe(s[i - 1].to + 1);
    expect(s.some((x) => x.leaderId === "bbus")).toBe(true);
  });
});

describe("tax route model", () => {
  const base = { amount: 100000, years: 5, priceReturn: 0.08, dividendYield: 0.012, marginalRate: 0.4274 };
  it("matches reference values", () => {
    const [g, us, uc] = compareRoutes(base);
    expect(Math.round(g.afterTax)).toBe(143426);
    expect(Math.round(us.afterTax)).toBe(144375);
    expect(Math.round(uc.afterTax)).toBe(145510);
    expect(Math.round(us.estateTaxExposure)).toBe(36583);
    expect(g.estateTaxExposure).toBe(0);
  });
  it("applies short-term rates within two years", () => {
    const [g] = compareRoutes({ ...base, years: 2 });
    expect(g.tax / (g.grossValue - g.costBasis)).toBeCloseTo(0.4274, 4);
  });
  it("does not tax losses", () => {
    const [g] = compareRoutes({ ...base, priceReturn: -0.2 });
    expect(g.tax).toBe(0);
  });
});
