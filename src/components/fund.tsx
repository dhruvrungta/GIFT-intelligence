import { BarChart3, GitCompare, Star } from "lucide-react";
import { actions, useStore } from "../lib/store";
import { FUND_BY_ID } from "../lib/data";
import { fundHref } from "../lib/router";
import { cx, Tip, useToast } from "./ui";

export const CAT_TONE: Record<string, string> = {
  "Retail scheme": "text-accent border-accent/30 bg-accent/10",
  "Cat I AIF": "text-[#B59CFF] border-[#B59CFF]/30 bg-[#B59CFF]/10",
  "Cat II AIF": "text-[#7FC8D8] border-[#7FC8D8]/30 bg-[#7FC8D8]/10",
  "Cat III AIF": "text-mute border-line bg-hover",
  "Angel fund": "text-warn border-warn/30 bg-warn/10",
};

export function CatChip({ cat }: { cat: string | null }) {
  if (!cat) return null;
  const short = cat.replace(/ \(per press.*$/, "");
  return <span className={cx("chip", CAT_TONE[short] ?? "text-mute border-line")}>{short}</span>;
}

export function FundLink({ id, className, children }: { id: string; className?: string; children?: React.ReactNode }) {
  const f = FUND_BY_ID[id];
  return <a href={fundHref(id)} className={cx("hover:text-accent", className)}>{children ?? f?.name ?? id}</a>;
}

export function WatchButton({ id, size = "sm" }: { id: string; size?: "sm" | "md" }) {
  const on = useStore((s) => s.watchlist.includes(id));
  const toast = useToast();
  return (
    <Tip content={on ? "Remove from watchlist" : "Add to watchlist"}>
      <button
        className={cx(size === "sm" ? "btn btn-ghost btn-icon btn-sm" : "btn", on && "text-warn")}
        aria-pressed={on}
        aria-label={on ? "Remove from watchlist" : "Add to watchlist"}
        onClick={(e) => { e.stopPropagation(); e.preventDefault(); actions.toggleWatch(id); toast(on ? "Removed from watchlist" : "Added to watchlist", on ? "info" : "pos"); }}>
        <Star size={14} fill={on ? "currentColor" : "none"} />{size === "md" && (on ? "Watching" : "Watchlist")}
      </button>
    </Tip>
  );
}

export function CompareButton({ id, size = "sm" }: { id: string; size?: "sm" | "md" }) {
  const on = useStore((s) => s.compare.includes(id));
  const n = useStore((s) => s.compare.length);
  const toast = useToast();
  const click = (e: React.MouseEvent) => {
    e.stopPropagation(); e.preventDefault();
    const r = actions.toggleCompare(id);
    if (r === "full") toast("Comparison holds up to 5 funds. Remove one first.", "warn");
    else toast(r === "added" ? <span>Added to comparison ({n + 1}/5). <a className="link" href="#compare">Open</a></span> : "Removed from comparison");
  };
  return (
    <Tip content={on ? "Remove from comparison" : "Add to comparison (max 5)"}>
      <button className={cx(size === "sm" ? "btn btn-ghost btn-icon btn-sm" : "btn", on && "text-accent")} aria-pressed={on} onClick={click} aria-label="Toggle comparison">
        <GitCompare size={14} />{size === "md" && (on ? "In comparison" : "Compare")}
      </button>
    </Tip>
  );
}

export function QualityBar({ q }: { q: { score: number; have: string[]; missing: string[] } }) {
  const pct = Math.round(q.score * 100);
  const col = pct >= 80 ? "bg-pos" : pct >= 50 ? "bg-warn" : "bg-faint";
  return (
    <Tip content={<div><div className="font-medium mb-1">Data completeness {pct}%</div><div className="text-mute">Have: {q.have.join(", ") || "none"}</div><div className="text-mute">Missing: {q.missing.join(", ") || "none"}</div></div>}>
      <span className="inline-flex items-center gap-1.5">
        <span className="w-10 h-1.5 rounded-full bg-line overflow-hidden"><span className={cx("block h-full", col)} style={{ width: `${pct}%` }} /></span>
        <span className="num text-2xs text-mute w-7">{pct}%</span>
      </span>
    </Tip>
  );
}

export function RegisterOnly() {
  return (
    <Tip content="Listed in the IFSCA register (11 Dec 2026) but no public documents were found: private placement. Register name and category are the only verified facts.">
      <span className="chip text-faint border-line"><BarChart3 size={10} />Register only</span>
    </Tip>
  );
}
