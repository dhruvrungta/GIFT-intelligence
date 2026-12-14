import { describe, expect, it } from "vitest";
import { DATA, FUND_BY_ID, FUNDS, fxOn, navSeries } from "../src/lib/data";
import { annualised, annualVol, correlation, drawdownSeries, indexed, maxDrawdown, monthly, portfolioSeries, rolling, sharpe, toInr, totalReturn, type Pt } from "../src/lib/metrics";
import { makeTools, SourceLedger } from "../src/lib/analyst";
import { researchNote } from "../src/lib/report";
import { isNA } from "../src/lib/format";

const pts: Pt[] = [["2026-01-01", 100], ["2026-01-02", 110], ["2026-01-03", 99], ["2026-01-04", 121]];

describe("metrics", () => {
  it("total return, indexing and drawdown", () => {
    expect(totalReturn(pts)).toBeCloseTo(21, 6);
    expect(indexed(pts)[3][1]).toBeCloseTo(121, 6);
    expect(maxDrawdown(pts)!.dd).toBeCloseTo(-10, 6);
    expect(drawdownSeries(pts).map((p) => +p[1].toFixed(4))).toEqual([0, 0, -10, 0]);
  });
  it("refuses to annualise under a year or compute risk on short series", () => {
    expect(annualised(pts)).toBeNull();
    expect(annualVol(pts)).toBeNull();
    expect(sharpe(pts)).toBeNull();
  });
  it("rolling and monthly returns", () => {
    expect(rolling(pts, 2).map((p) => +p[1].toFixed(4))).toEqual([-1, 10]);
    const m = monthly([["2026-01-05", 100], ["2026-01-30", 110], ["2026-02-27", 121]]);
    expect(m.map((x) => +x.ret.toFixed(4))).toEqual([10, 10]);
    expect(m[0].partial).toBe(true);
  });
  it("portfolio series uses only common dates and normalises weights", () => {
    const a: Pt[] = [["d1", 100], ["d2", 110], ["d3", 121]];
    const b: Pt[] = [["d1", 50], ["d3", 50]];
    const p = portfolioSeries([a, b], [1, 1]);
    expect(p.map((x) => x[0])).toEqual(["d1", "d3"]);
    expect(p[1][1]).toBeCloseTo(110.5, 6);
  });
  it("correlation of a series with itself is 1", () => {
    const s = navSeries("ppsp")!.points;
    expect(correlation(s, s)!.rho).toBeCloseTo(1, 8);
  });
  it("INR conversion uses the fixing on or before the date", () => {
    const d = DATA.fx[10][0];
    expect(toInr([[d, 2]], fxOn)[0][1]).toBeCloseTo(2 * DATA.fx[10][1], 8);
    expect(fxOn("1990-01-01")).toBeNull();
  });
});

describe("data integrity", () => {
  it("universe matches the register snapshot", () => {
    const b = DATA.meta.registerBreakdown;
    const schemesInRegister = DATA.schemes.filter((s) => s.inRegister).length;
    expect(schemesInRegister).toBe(b["Retail Scheme"] + b["Category I AIF"] + b["Category II AIF"] + b["Category III AIF"] + b["Angel Fund"]);
    expect(DATA.meta.registerTotal).toBe(DATA.register.length);
  });
  it("every researched fund links to a scheme and to existing documents", () => {
    const ids = new Set(DATA.documents.map((d) => d.id));
    for (const f of FUNDS) {
      expect(DATA.schemes.some((s) => s.fundId === f.id)).toBe(true);
      expect(f.documents.length).toBeGreaterThan(0);
      f.documents.forEach((d) => expect(ids.has(d)).toBe(true));
    }
  });
  it("never stores a missing figure as zero", () => {
    for (const f of FUNDS) {
      if (isNA(f.nav.text)) expect(f.nav.value).toBeNull();
      if (isNA(f.aum.text)) expect(f.aum.usdM).toBeNull();
      if (f.eligibility.minUSD !== null) expect(f.eligibility.minUSD).toBeGreaterThan(0);
    }
  });
  it("register-only schemes carry no researched fields", () => {
    for (const s of DATA.schemes.filter((x) => x.research === "Register data only")) {
      expect(s.fundId).toBeNull();
    }
  });
  it("NAV series are sorted and positive", () => {
    for (const s of Object.values(DATA.nav)) for (const pts of Object.values(s.classes)) {
      for (let i = 1; i < pts.length; i++) expect(pts[i][0] > pts[i - 1][0]).toBe(true);
      pts.forEach((p) => expect(p[1]).toBeGreaterThan(0));
    }
  });
});

describe("AI analyst tools", () => {
  it("only hand out source ids that exist, and record excerpts", async () => {
    const ledger = new SourceLedger();
    const tools = makeTools(ledger, []);
    const get = tools.find((t) => t.name === "get_fund")!;
    const rec = (await get.execute({ id: "ppsp" } as never)) as Record<string, { source_id?: string | null }>;
    expect(rec.nav.source_id).toBeTruthy();
    const ids = new Set(DATA.documents.map((d) => d.id));
    for (const c of ledger.map.values()) {
      expect(ids.has(c.id) || c.id.startsWith("R")).toBe(true);
      expect(c.excerpts.length).toBeGreaterThan(0);
    }
  });
  it("reports unknown funds instead of inventing them", async () => {
    const tools = makeTools(new SourceLedger(), []);
    const r = (await tools.find((t) => t.name === "get_fund")!.execute({ id: "not-a-fund" } as never)) as { error?: string };
    expect(r.error).toMatch(/No researched fund/);
  });
});

describe("research note", () => {
  it("is built from fields and contains no undefined values", () => {
    for (const id of ["ppsp", "hflx", "kdr"]) {
      const n = researchNote(FUND_BY_ID[id]);
      expect(n).not.toMatch(/undefined|NaN/);
      expect(n).toContain(FUND_BY_ID[id].name);
    }
  });
});
