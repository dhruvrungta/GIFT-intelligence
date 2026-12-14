import { useMemo, useState } from "react";
import { Download, RotateCcw, Trophy } from "lucide-react";
import raw from "../data/scored.json";
import { CRITERIA, CRITERION_KEYS, getMandate, MANDATES, monteCarlo, normalise, pick, rankFunds, WEIGHT_PRESETS } from "../engine";
import type { Dataset, MandateId, Weights } from "../engine";
import { FUND_BY_ID } from "../lib/data";
import { saveFile, toCsv } from "../lib/platform";
import { Page, PageHeader } from "../components/page";
import { SERIES } from "../components/charts";
import { CatChip } from "../components/fund";
import { Callout, cx, InfoTip, Panel, Segmented, Switch, Tip, useToast } from "../components/ui";

const D = raw as unknown as Dataset;
const FUNDS = D.funds;
const COLORS: Record<string, string> = { ret: SERIES[0], cost: SERIES[1], tax: SERIES[2], acc: SERIES[3], mgr: SERIES[4], fit: "#7C8798" };

export default function Scorecard() {
  const toast = useToast();
  const [mid, setMid] = useState<MandateId>("retail");
  const mandate = getMandate(mid);
  const [weights, setWeights] = useState<Weights>({ ...mandate.defaultWeights });
  const [openOnly, setOpenOnly] = useState(true);
  const setMandate = (m: MandateId) => { setMid(m); setWeights({ ...getMandate(m).defaultWeights }); };
  const n = normalise(weights);
  const ranked = useMemo(() => rankFunds(FUNDS, weights, mandate, { openOnly }), [weights, mandate, openOnly]);
  const mc = useMemo(() => monteCarlo(FUNDS, weights, mandate, { draws: 2000, spread: 0.5, seed: 7, openOnly }), [weights, mandate, openOnly]);
  const top = pick(ranked);
  const runner = ranked.find((r) => r.eligibleForPick && r !== top);
  const win = (id: string) => mc.find((x) => x.fund.id === id)?.winRate ?? 0;
  const isDefault = CRITERION_KEYS.every((k) => weights[k] === mandate.defaultWeights[k]);

  const exportCsv = async () => {
    const rows: (string | number)[][] = [["Rank", "Fund", "Composite", ...CRITERIA.map((c) => `${c.short} score`), "Win rate (2,000 draws)", "Eligible for pick"]];
    ranked.forEach((r) => rows.push([r.rank, r.fund.name, r.composite.toFixed(2), ...CRITERION_KEYS.map((k) => String(k === "fit" ? (mandate.fitBasis === "retail" ? r.fund.scores.fitRetail : r.fund.scores.fitInstitutional) : r.fund.scores[k])), `${(win(r.fund.id) * 100).toFixed(1)}%`, r.eligibleForPick ? "yes" : "closed to new money"]));
    rows.push([]); rows.push(["Weights", ...CRITERION_KEYS.map((k) => `${k} ${(n[k] * 100).toFixed(1)}%`)]);
    const r = await saveFile(`gift-scorecard-${mid}.csv`, toCsv(rows), "text/csv");
    toast(r === "declined" ? "Download cancelled" : "Scorecard exported", r === "declined" ? "warn" : "pos");
  };

  return (
    <Page>
      <PageHeader title="Scorecard & Pick" sub="Project 2 answer: the 30 funds with enough public data, scored 0–10 on six criteria with a written reason for each score, ranked for the investor you choose."
        meta="Scores are analyst judgements made against written rules, shown separately from fund data. Hover any score for its reason."
        actions={<button className="btn" onClick={exportCsv}><Download size={14} />Export</button>} />

      <div className="panel p-3 flex flex-wrap items-center gap-3">
        <span className="label">Investor</span>
        <Segmented value={mid} onChange={setMandate} options={MANDATES.map((m) => ({ id: m.id, label: m.label }))} />
        <label className="flex items-center gap-2 text-sm text-mute ml-auto"><Switch checked={openOnly} onChange={setOpenOnly} label="Open to new money only" />Pick only funds open to new money</label>
      </div>
      <p className="text-xs text-mute mt-2 px-1">{mandate.investor}. {mandate.description}</p>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-3 mt-3">
        <div className="flex flex-col gap-3 min-w-0">
          {top && (
            <section className="panel p-4 border-accent/40">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="label flex items-center gap-1.5"><Trophy size={12} className="text-warn" />Pick for this investor{!isDefault && " · custom weights"}</div>
                  <a href={`#fund-${top.fund.id}`} className="block text-xl font-semibold mt-1 hover:text-accent">{top.fund.name}</a>
                  <div className="text-sm text-mute mt-0.5">{top.fund.strategy} · {top.fund.minTicket} minimum · {top.fund.feesText}</div>
                </div>
                <div className="flex gap-6">
                  <div><div className="label">Score</div><div className="num text-2xl font-semibold">{top.composite.toFixed(2)}</div></div>
                  <div><div className="label flex items-center gap-1">Robustness<InfoTip content="Share of 2,000 random re-weightings (each weight scaled by 50–150%) in which this fund comes first." /></div><div className="num text-2xl font-semibold">{(win(top.fund.id) * 100).toFixed(0)}%</div></div>
                </div>
              </div>
              {runner && <p className="text-sm text-mute mt-3">Runner-up: <a className="link" href={`#fund-${runner.fund.id}`}>{runner.fund.name}</a> at {runner.composite.toFixed(2)} ({(win(runner.fund.id) * 100).toFixed(0)}% of re-weightings). {win(top.fund.id) < 0.6 ? "The call is close: the pick depends on how you weight the criteria." : "The pick holds across most reasonable weightings."}</p>}
              <p className="text-2xs text-faint mt-2">Data gaps for the pick: {top.fund.dataGaps || "none recorded"}.</p>
            </section>
          )}

          <Panel title="Ranking" sub={`${ranked.length} eligible funds`} bodyClass="p-0">
            <div className="overflow-x-auto">
              <table className="dt min-w-[820px]">
                <thead><tr><th className="w-10">#</th><th>Fund</th><th className="w-40">Composite</th><th className="text-right">Wins</th>{CRITERIA.map((c) => <th key={c.key} className="text-right"><Tip content={c.definition}><span>{c.short} <span className="text-faint num">{(n[c.key] * 100).toFixed(0)}%</span></span></Tip></th>)}</tr></thead>
                <tbody>
                  {ranked.map((r) => {
                    const f = FUND_BY_ID[r.fund.id];
                    return (
                      <tr key={r.fund.id} className={cx(!r.eligibleForPick && "opacity-50")}>
                        <td className="num text-mute">{r.rank}</td>
                        <td className="max-w-[250px]"><a href={`#fund-${r.fund.id}`} className="block truncate hover:text-accent font-medium" title={r.fund.name}>{r.fund.name}</a><div className="flex items-center gap-2 mt-0.5">{f ? <CatChip cat={f.categoryShort} /> : <span className="text-2xs text-mute">{r.fund.category}</span>}{!r.eligibleForPick && <span className="text-2xs text-warn">Closed to new money</span>}</div></td>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="flex h-2 w-24 rounded-sm overflow-hidden bg-line">{CRITERION_KEYS.map((k) => <span key={k} style={{ width: `${r.contributions[k] * 10}%`, background: COLORS[k] }} />)}</div>
                            <span className="num text-sm">{r.composite.toFixed(2)}</span>
                          </div>
                        </td>
                        <td className="num text-right text-sm">{(win(r.fund.id) * 100).toFixed(0)}%</td>
                        {CRITERION_KEYS.map((k) => {
                          const v = k === "fit" ? (mandate.fitBasis === "retail" ? r.fund.scores.fitRetail : r.fund.scores.fitInstitutional) : r.fund.scores[k];
                          return <td key={k} className="text-right"><Tip content={r.fund.rationale[k]}><span className={cx("num cursor-help", v >= 8 ? "text-pos" : v <= 4 ? "text-neg" : "text-fg")}>{v.toFixed(1)}</span></Tip></td>;
                        })}

                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-2 border-t border-line flex flex-wrap gap-3 text-2xs text-mute">
              {CRITERIA.map((c) => <span key={c.key} className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ background: COLORS[c.key] }} />{c.short}</span>)}
              <span className="text-faint">Bar = weighted contribution to the composite. Wins = share of 2,000 re-weightings won.</span>
            </div>
          </Panel>
        </div>

        <div className="flex flex-col gap-3">
          <Panel title="Weights" actions={<button className="btn btn-ghost btn-sm" disabled={isDefault} onClick={() => setWeights({ ...mandate.defaultWeights })}><RotateCcw size={12} />Reset</button>}>
            <div className="flex flex-wrap gap-1.5 mb-4">
              {WEIGHT_PRESETS.map((p) => <button key={p.id} className="btn btn-sm" onClick={() => setWeights(p.weights(mandate))}>{p.label}</button>)}
            </div>
            <div className="flex flex-col gap-3">
              {CRITERIA.map((c) => (
                <div key={c.key}>
                  <div className="flex items-center justify-between text-sm"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: COLORS[c.key] }} />{c.label}<InfoTip content={c.definition} /></span><span className="num text-mute">{(n[c.key] * 100).toFixed(0)}%</span></div>
                  <input type="range" min={0} max={50} step={1} value={weights[c.key]} onChange={(e) => setWeights({ ...weights, [c.key]: +e.target.value })} className="w-full mt-1 accent-[rgb(var(--accent))]" aria-label={`${c.label} weight`} />
                </div>
              ))}
            </div>
            <p className="text-2xs text-faint mt-3">Weights are normalised to 100%. Changing them re-ranks the funds and re-runs the robustness test.</p>
          </Panel>
          <Callout tone="info" title="Why only 30 funds are scored">The other 45 researched funds publish too little (no fees, returns or minimum) to score fairly, and 387 register schemes publish nothing. They stay visible in the Fund Universe with N/A values.</Callout>
          <Callout tone="warn" title="Short track records">Almost every outbound fund launched in 2025–26, so no fund has a 3-year GIFT-vehicle record. Return scores lean on 6-month and since-launch figures, and on the master or underlying fund's history where labelled.</Callout>
        </div>
      </div>
    </Page>
  );
}
