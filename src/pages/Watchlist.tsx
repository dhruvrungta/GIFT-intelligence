import { GitCompare, Star } from "lucide-react";
import { FUND_BY_ID } from "../lib/data";
import { fmtDate, fmtPct, fmtUsd, tone } from "../lib/format";
import { actions, useStore } from "../lib/store";
import { go } from "../lib/router";
import { Page, PageHeader } from "../components/page";
import { CatChip, FundLink, QualityBar, WatchButton } from "../components/fund";
import { Empty, NA, useToast, VBadge } from "../components/ui";

export default function Watchlist() {
  const ids = useStore((s) => s.watchlist);
  const toast = useToast();
  const fs = ids.map((id) => FUND_BY_ID[id]).filter(Boolean);
  return (
    <Page>
      <PageHeader title="Watchlist" sub="Funds you are following. Saved in this browser."
        actions={<button className="btn" disabled={fs.length < 2} onClick={() => { actions.setCompare(ids.slice(0, 5)); if (ids.length > 5) toast("First 5 funds added to the comparison", "warn"); go("compare"); }}><GitCompare size={14} />Compare {Math.min(5, fs.length)}</button>} />
      <div className="panel overflow-x-auto">
        {!fs.length ? (
          <Empty icon={<Star size={22} />} title="Your watchlist is empty" action={<a className="btn" href="#universe">Browse the universe</a>}>Star any fund in the universe or on its profile.</Empty>
        ) : (
          <table className="dt min-w-[860px]">
            <thead><tr><th /><th>Fund</th><th>Category</th><th className="text-right">NAV</th><th>NAV date</th><th className="text-right">1M</th><th className="text-right">Since inception</th><th className="text-right">Minimum</th><th>Data</th></tr></thead>
            <tbody>
              {fs.map((f) => (
                <tr key={f.id}>
                  <td className="w-9"><WatchButton id={f.id} /></td>
                  <td><FundLink id={f.id} className="font-medium" /><div className="text-2xs text-faint">{f.fme}</div></td>
                  <td><CatChip cat={f.categoryShort} /></td>
                  <td className="num text-right">{f.nav.value !== null ? f.nav.value.toFixed(4) : <NA />}</td>
                  <td className="text-xs"><span className="inline-flex items-center gap-1.5 num">{f.nav.date ? fmtDate(f.nav.date) : <NA />}{f.nav.date && <VBadge v={f.nav.status} compact />}</span></td>
                  <td className={`num text-right ${tone(f.perf.r1m)}`}>{f.perf.r1m !== null ? fmtPct(f.perf.r1m) : <NA />}</td>
                  <td className={`num text-right ${tone(f.perf.rsi)}`}>{f.perf.rsi !== null ? fmtPct(f.perf.rsi) : <NA />}</td>
                  <td className="num text-right">{f.eligibility.minUSD !== null ? fmtUsd(f.eligibility.minUSD) : <NA />}</td>
                  <td><QualityBar q={f.quality} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Page>
  );
}
