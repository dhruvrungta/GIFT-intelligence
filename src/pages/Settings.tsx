import { useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import { DATA, META } from "../lib/data";
import { fmtDate } from "../lib/format";
import { saveFile } from "../lib/platform";
import { actions, getState, useStore } from "../lib/store";
import { Page, PageHeader } from "../components/page";
import { Dialog, Kbd, Panel, Segmented, useToast } from "../components/ui";
import { initials } from "../components/layout/Shell";

export default function SettingsPage() {
  const s = useStore((x) => x.settings);
  const counts = {
    w: useStore((x) => x.watchlist.length), f: useStore((x) => x.savedFilters.length),
    c: useStore((x) => x.savedComparisons.length), h: useStore((x) => x.analystHistory.length),
  };
  const toast = useToast();
  const [name, setName] = useState(s.profileName);
  const [confirm, setConfirm] = useState(false);
  return (
    <Page className="max-w-[980px]">
      <PageHeader title="Settings" sub="Preferences and workspace data are stored in this browser only." />
      <div className="flex flex-col gap-3">
        <Panel title="Profile">
          <div className="flex items-center gap-4">
            <span className="w-12 h-12 rounded-full bg-accent/20 text-accent flex items-center justify-center text-base font-semibold">{initials(name)}</span>
            <div className="flex-1 max-w-sm">
              <label className="label" htmlFor="pname">Display name</label>
              <div className="flex gap-2 mt-1.5">
                <input id="pname" className="input" value={name} onChange={(e) => setName(e.target.value)} />
                <button className="btn btn-primary" disabled={!name.trim() || name === s.profileName} onClick={() => { actions.settings({ profileName: name.trim() }); toast("Profile updated", "pos"); }}>Save</button>
              </div>
            </div>
          </div>
        </Panel>
        <Panel title="Appearance">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><div className="label mb-1.5">Theme</div><Segmented value={s.theme} onChange={(v) => actions.settings({ theme: v })} options={[{ id: "dark", label: "Dark" }, { id: "light", label: "Light" }]} /></div>
            <div><div className="label mb-1.5">Table density</div><Segmented value={s.density} onChange={(v) => actions.settings({ density: v })} options={[{ id: "compact", label: "Compact" }, { id: "comfortable", label: "Comfortable" }]} /></div>
          </div>
        </Panel>
        <Panel title="Analytics">
          <label className="label" htmlFor="rf">Risk-free rate for Sharpe and Sortino (% per year)</label>
          <input id="rf" type="number" step={0.1} className="input mt-1.5 w-32 num" value={s.riskFree} onChange={(e) => actions.settings({ riskFree: +e.target.value })} />
          <p className="text-xs text-mute mt-1.5">Default 0%. No risk-free series is bundled, so enter the rate you want to use (for example a 3-month US Treasury yield).</p>
        </Panel>
        <Panel title="Keyboard shortcuts">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {[["Search", <><Kbd>⌘</Kbd><Kbd>K</Kbd> or <Kbd>/</Kbd></>], ["Market Overview", <><Kbd>G</Kbd><Kbd>1</Kbd></>], ["Fund Universe", <><Kbd>G</Kbd><Kbd>2</Kbd></>], ["Fund Comparison", <><Kbd>G</Kbd><Kbd>3</Kbd></>], ["Portfolio Lab", <><Kbd>G</Kbd><Kbd>4</Kbd></>], ["AI Research Analyst", <><Kbd>G</Kbd><Kbd>5</Kbd></>], ["Sources & Documents", <><Kbd>G</Kbd><Kbd>6</Kbd></>], ["Watchlist", <><Kbd>G</Kbd><Kbd>W</Kbd></>], ["Close dialogs", <Kbd>Esc</Kbd>]].map(([l, k], i) => (
              <div key={i} className="flex items-center justify-between border-b border-line/60 py-1.5"><span className="text-mute">{l}</span><span className="flex items-center gap-1">{k}</span></div>
            ))}
          </div>
        </Panel>
        <Panel title="Workspace data">
          <p className="text-sm text-mute">{counts.w} watched funds · {counts.f} saved filter views · {counts.c} saved comparisons · {counts.h} analyst conversations</p>
          <div className="flex flex-wrap gap-2 mt-3">
            <button className="btn" onClick={async () => { const r = await saveFile("gift-intelligence-workspace.json", JSON.stringify(getState(), null, 2), "application/json"); toast(r === "declined" ? "Download cancelled" : "Workspace exported", r === "declined" ? "warn" : "pos"); }}><Download size={14} />Export workspace</button>
            <button className="btn text-neg" onClick={() => setConfirm(true)}><RotateCcw size={14} />Reset workspace</button>
          </div>
        </Panel>
        <Panel title="About the data">
          <dl className="kv">
            <dt>Research snapshot</dt><dd>{fmtDate(META.asOf)}</dd>
            <dt>Universe</dt><dd>IFSCA register, Fund Management ({META.registerTotal} entries, observed {fmtDate(META.registerObserved)})</dd>
            <dt>Researched funds</dt><dd>{DATA.funds.length}, with {DATA.documents.length} source documents</dd>
            <dt>Daily NAV series</dt><dd>{Object.values(DATA.nav).map((n) => n.fund).join(", ")} (AMC NAV archives)</dd>
            <dt>USD/INR</dt><dd>{META.fxSource.name}, latest {fmtDate(META.fxSource.latest)}</dd>
            <dt>S&amp;P 500</dt><dd>{META.spxSource.name}, latest {META.spxSource.latest}. {META.spxSource.note}</dd>
            <dt>Conventions</dt><dd>N/A means searched and not publicly available. Unverified means a secondary aggregator or press source. Model scores and scenario shocks are labelled as such and never appear as fund data.</dd>
          </dl>
        </Panel>
      </div>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Reset workspace?" width={420}
        footer={<><button className="btn" onClick={() => setConfirm(false)}>Cancel</button><button className="btn btn-primary !bg-neg !border-neg" onClick={() => { actions.reset(); setConfirm(false); setName("Analyst"); toast("Workspace reset"); }}>Reset</button></>}>
        <p className="text-sm text-mute">This clears your watchlist, saved views, comparisons, portfolio and analyst history in this browser. Fund data is not affected.</p>
      </Dialog>
    </Page>
  );
}
