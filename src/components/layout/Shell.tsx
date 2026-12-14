import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Command } from "cmdk";
import {
  Bell, BookOpen, Bot, ChevronLeft, ChevronRight, Clock, FileText, FlaskConical, GitCompare, LayoutDashboard, Menu, Moon,
  Search, Settings, Star, Sun, Table2, Trophy, User, X,
} from "lucide-react";
import { DATA, FUND_BY_ID, FUNDS, META, SCHEMES } from "../../lib/data";
import { fmtDate } from "../../lib/format";
import { go, useRoute, type Route } from "../../lib/router";
import { actions, useStore } from "../../lib/store";
import { cx, Kbd, Popover, Tip } from "../ui";

export const NAV: { id: Route["page"]; label: string; icon: ReactNode; key: string }[] = [
  { id: "overview", label: "Market Overview", icon: <LayoutDashboard size={16} />, key: "1" },
  { id: "universe", label: "Fund Universe", icon: <Table2 size={16} />, key: "2" },
  { id: "scorecard", label: "Scorecard & Pick", icon: <Trophy size={16} />, key: "7" },
  { id: "compare", label: "Fund Comparison", icon: <GitCompare size={16} />, key: "3" },
  { id: "portfolio", label: "Portfolio Lab", icon: <FlaskConical size={16} />, key: "4" },
  { id: "analyst", label: "AI Research Analyst", icon: <Bot size={16} />, key: "5" },
  { id: "sources", label: "Sources & Documents", icon: <BookOpen size={16} />, key: "6" },
];

function Logo({ collapsed }: { collapsed: boolean }) {
  return (
    <a href="#overview" className="flex items-center gap-2.5 h-14 px-4 border-b border-line shrink-0">
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <rect x="1" y="1" width="20" height="20" rx="4" fill="none" stroke="rgb(var(--accent))" strokeWidth="1.5" />
        <path d="M6 15V9M11 15V6M16 15v-4" stroke="rgb(var(--fg))" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      {!collapsed && (
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-[0.08em]">GIFT INTELLIGENCE</div>
          <div className="text-2xs text-mute">IFSC fund research</div>
        </div>
      )}
    </a>
  );
}

export function Sidebar({ mobileOpen, onClose }: { mobileOpen: boolean; onClose: () => void }) {
  const route = useRoute();
  const settings = useStore((s) => s.settings);
  const collapsed = settings.sidebarCollapsed && !mobileOpen;
  const watch = useStore((s) => s.watchlist.length);
  const cmp = useStore((s) => s.compare.length);
  const active = (id: string) => route.page === id || (id === "universe" && route.page === "fund");
  const item = (id: string, label: string, icon: ReactNode, badge?: number, key?: string) => (
    <a key={id} href={`#${id}`} onClick={onClose}
      className={cx("group relative flex items-center gap-3 h-9 rounded-md text-sm", collapsed ? "justify-center w-10 mx-auto" : "px-3",
        active(id) ? "bg-hover text-fg" : "text-mute hover:text-fg hover:bg-hover/60")}>
      {active(id) && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded bg-accent" />}
      {collapsed ? <Tip content={label}><span>{icon}</span></Tip> : icon}
      {!collapsed && <span className="flex-1 truncate">{label}</span>}
      {!collapsed && badge ? <span className="num text-2xs text-mute">{badge}</span> : null}
      {!collapsed && key && !badge && <span className="text-2xs text-faint opacity-0 group-hover:opacity-100">G {key}</span>}
    </a>
  );
  return (
    <>
      {mobileOpen && <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={onClose} />}
      <aside className={cx("bg-side border-r border-line flex flex-col shrink-0 z-50 transition-[width] duration-150",
        "fixed inset-y-0 left-0 lg:static", mobileOpen ? "translate-x-0 w-64" : "-translate-x-full lg:translate-x-0",
        collapsed ? "lg:w-[60px]" : "lg:w-60")}>
        <div className="flex items-center justify-between">
          <Logo collapsed={collapsed} />
          {mobileOpen && <button className="btn btn-ghost btn-icon mr-2" onClick={onClose} aria-label="Close menu"><X size={16} /></button>}
        </div>
        <nav className="flex-1 overflow-y-auto py-3 flex flex-col gap-0.5 px-2" aria-label="Main">
          {!collapsed && <div className="label px-3 pb-1.5">Research</div>}
          {NAV.map((n) => item(n.id, n.label, n.icon, n.id === "compare" ? cmp : undefined, n.key))}
          {!collapsed && <div className="label px-3 pt-4 pb-1.5">Workspace</div>}
          {collapsed && <div className="h-3" />}
          {item("watchlist", "Watchlist", <Star size={16} />, watch)}
        </nav>
        <div className="border-t border-line p-2 flex flex-col gap-0.5">
          {item("settings", "Settings", <Settings size={16} />)}
          <button onClick={() => actions.settings({ theme: settings.theme === "dark" ? "light" : "dark" })}
            className={cx("flex items-center gap-3 h-9 rounded-md text-sm text-mute hover:text-fg hover:bg-hover/60", collapsed ? "justify-center w-10 mx-auto" : "px-3")}>
            {settings.theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            {!collapsed && <span>{settings.theme === "dark" ? "Light theme" : "Dark theme"}</span>}
          </button>
          <a href="#settings" className={cx("flex items-center gap-3 h-11 rounded-md hover:bg-hover/60", collapsed ? "justify-center" : "px-2.5")}>
            <span className="w-7 h-7 rounded-full bg-accent/20 text-accent flex items-center justify-center text-xs font-semibold shrink-0">{initials(settings.profileName)}</span>
            {!collapsed && <span className="min-w-0"><span className="block text-sm truncate">{settings.profileName}</span><span className="block text-2xs text-mute">Local workspace</span></span>}
          </a>
          <button className="hidden lg:flex items-center justify-center h-7 rounded-md text-faint hover:text-fg hover:bg-hover/60" onClick={() => actions.settings({ sidebarCollapsed: !settings.sidebarCollapsed })} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        </div>
      </aside>
    </>
  );
}

export const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("") || "A";

function crumbs(route: Route): { label: string; href?: string }[] {
  const base = { label: "GIFT Intelligence", href: "#overview" };
  if (route.page === "fund") {
    const f = FUND_BY_ID[route.id];
    return [base, { label: "Fund Universe", href: "#universe" }, { label: f?.name ?? "Unknown fund" }];
  }
  const n = NAV.find((x) => x.id === route.page);
  return [base, { label: n?.label ?? (route.page === "watchlist" ? "Watchlist" : "Settings") }];
}

/** Notifications are derived from the dataset: real observations, staleness on watched funds, and the register snapshot. */
export function useNotifications() {
  const watch = useStore((s) => s.watchlist);
  const read = useStore((s) => s.readNotes);
  return useMemo(() => {
    const out: { id: string; title: string; body: string; date: string; href: string }[] = [];
    for (const id of watch) {
      const f = FUND_BY_ID[id];
      if (!f) continue;
      if (f.nav.date) out.push({ id: `nav-${id}-${f.nav.date}`, title: `${f.name}: latest NAV`, body: `${f.nav.text ?? "N/A"} observed ${fmtDate(f.nav.date)}`, date: f.nav.date, href: `#fund-${id}` });
      if (f.nav.status === "stale" || f.aum.status === "stale") out.push({ id: `stale-${id}`, title: `${f.name}: stale data`, body: "Latest NAV or AUM observation is more than 45 days old.", date: f.nav.date ?? f.aum.date ?? META.asOf, href: `#fund-${id}` });
    }
    out.push({ id: `reg-${META.registerObserved}`, title: "IFSCA register snapshot", body: `${META.registerTotal} Fund Management entries observed`, date: META.registerObserved, href: "#sources" });
    const fx = DATA.fx[DATA.fx.length - 1];
    if (fx) out.push({ id: `fx-${fx[0]}`, title: "USD/INR reference rate", body: `${fx[1].toFixed(2)} on ${fmtDate(fx[0])} (Federal Reserve H.10)`, date: fx[0], href: "#compare" });
    out.sort((a, b) => b.date.localeCompare(a.date));
    return out.map((n) => ({ ...n, unread: !read.includes(n.id) }));
  }, [watch, read]);
}

export function Topbar({ onMenu, onSearch }: { onMenu: () => void; onSearch: () => void }) {
  const route = useRoute();
  const recent = useStore((s) => s.recent);
  const watch = useStore((s) => s.watchlist);
  const settings = useStore((s) => s.settings);
  const notes = useNotifications();
  const unread = notes.filter((n) => n.unread).length;
  const c = crumbs(route);
  return (
    <header className="h-14 shrink-0 border-b border-line bg-bg/95 backdrop-blur flex items-center gap-3 px-3 lg:px-5 sticky top-0 z-30">
      <button className="btn btn-ghost btn-icon lg:hidden" onClick={onMenu} aria-label="Open menu"><Menu size={16} /></button>
      <nav aria-label="Breadcrumb" className="hidden md:flex items-center gap-1.5 text-sm min-w-0 flex-1">
        {c.map((x, i) => (
          <span key={i} className="flex items-center gap-1.5 min-w-0">
            {i > 0 && <ChevronRight size={12} className="text-faint shrink-0" />}
            {x.href ? <a href={x.href} className="text-mute hover:text-fg truncate">{x.label}</a> : <span className="text-fg truncate">{x.label}</span>}
          </span>
        ))}
      </nav>
      <button onClick={onSearch} className="flex items-center gap-2 h-8 px-2.5 rounded-md border border-line bg-bg2 text-sm text-faint hover:border-faint flex-1 min-w-0 md:flex-none md:w-72">
        <Search size={14} className="shrink-0" /><span className="flex-1 text-left truncate">Search funds, managers, documents</span><span className="hidden sm:inline-flex"><Kbd>⌘K</Kbd></span>
      </button>
      <div className="flex items-center gap-0.5 shrink-0">
        <span className="hidden sm:inline-flex"><Popover align="right" width={320} trigger={({ toggle }) => (
          <Tip content="Recently viewed" side="bottom"><button className="btn btn-ghost btn-icon" onClick={toggle} aria-label="Recently viewed"><Clock size={16} /></button></Tip>
        )}>
          {(close) => (
            <div className="py-1">
              <div className="label px-3 py-2">Recently viewed</div>
              {recent.length === 0 && <div className="px-3 pb-3 text-sm text-mute">Funds you open appear here.</div>}
              {recent.map((r) => FUND_BY_ID[r.id] && (
                <button key={r.id} onClick={() => { go(`fund-${r.id}`); close(); }} className="w-full text-left px-3 py-1.5 hover:bg-hover">
                  <div className="text-sm truncate">{FUND_BY_ID[r.id].name}</div>
                  <div className="text-2xs text-faint">{new Date(r.at).toLocaleString()}</div>
                </button>
              ))}
            </div>
          )}
        </Popover></span>
        <Popover align="right" width={320} trigger={({ toggle }) => (
          <Tip content="Saved funds" side="bottom"><button className="btn btn-ghost btn-icon relative" onClick={toggle} aria-label="Saved funds"><Star size={16} />{watch.length > 0 && <span className="absolute top-1 right-1 num text-[9px] text-warn">{watch.length}</span>}</button></Tip>
        )}>
          {(close) => (
            <div className="py-1">
              <div className="flex items-center justify-between px-3 py-2"><span className="label">Watchlist</span><a href="#watchlist" onClick={close} className="text-xs link">Open</a></div>
              {watch.length === 0 && <div className="px-3 pb-3 text-sm text-mute">Star a fund to save it here.</div>}
              {watch.map((id) => FUND_BY_ID[id] && (
                <button key={id} onClick={() => { go(`fund-${id}`); close(); }} className="w-full text-left px-3 py-1.5 hover:bg-hover">
                  <div className="text-sm truncate">{FUND_BY_ID[id].name}</div>
                  <div className="text-2xs text-faint">{FUND_BY_ID[id].categoryShort} · NAV {FUND_BY_ID[id].nav.text ?? "N/A"}</div>
                </button>
              ))}
            </div>
          )}
        </Popover>
        <Popover align="right" width={340} trigger={({ toggle }) => (
          <Tip content="Notifications" side="bottom"><button className="btn btn-ghost btn-icon relative" onClick={toggle} aria-label={`Notifications, ${unread} unread`}><Bell size={16} />{unread > 0 && <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-accent" />}</button></Tip>
        )}>
          {(close) => (
            <div>
              <div className="flex items-center justify-between px-3 h-10 border-b border-line">
                <span className="text-sm font-medium">Notifications</span>
                <button className="text-xs link" onClick={() => actions.markRead(notes.map((n) => n.id))}>Mark all read</button>
              </div>
              <div className="max-h-80 overflow-auto">
                {notes.map((n) => (
                  <button key={n.id} onClick={() => { actions.markRead([n.id]); go(n.href); close(); }} className="w-full text-left px-3 py-2 hover:bg-hover border-b border-line/60 flex gap-2">
                    <span className={cx("mt-1.5 w-1.5 h-1.5 rounded-full shrink-0", n.unread ? "bg-accent" : "bg-transparent")} />
                    <span className="min-w-0">
                      <span className="block text-sm truncate">{n.title}</span>
                      <span className="block text-xs text-mute">{n.body}</span>
                      <span className="block text-2xs text-faint mt-0.5">{fmtDate(n.date)}</span>
                    </span>
                  </button>
                ))}
              </div>
              <div className="px-3 py-2 text-2xs text-faint">Generated from the dataset for funds on your watchlist.</div>
            </div>
          )}
        </Popover>
        <a href="#settings" className="ml-1 w-8 h-8 rounded-full bg-accent/20 text-accent flex items-center justify-center text-xs font-semibold" aria-label="Profile and settings">{initials(settings.profileName)}</a>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ Command palette */
export function CommandPalette({ open, setOpen }: { open: boolean; setOpen: (o: boolean) => void }) {
  const [q, setQ] = useState("");
  useEffect(() => { if (!open) setQ(""); }, [open]);
  const run = (fn: () => void) => { fn(); setOpen(false); };
  const ql = q.trim().toLowerCase();
  const schemes = useMemo(() => (ql.length < 2 ? [] : SCHEMES.filter((s) => !s.fundId && s.name.toLowerCase().includes(ql)).slice(0, 8)), [ql]);
  const fmes = useMemo(() => (ql.length < 2 ? [] : DATA.fmes.filter((f) => f.name.toLowerCase().includes(ql)).slice(0, 6)), [ql]);
  const docs = useMemo(() => (ql.length < 2 ? [] : DATA.documents.filter((d) => d.title.toLowerCase().includes(ql) || (d.url ?? "").toLowerCase().includes(ql)).slice(0, 6)), [ql]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] bg-black/55 flex items-start justify-center pt-[12vh] px-3" onMouseDown={() => setOpen(false)}>
      <div className="w-full max-w-[640px] rounded-lg border border-line bg-bg2 shadow-2xl overflow-hidden" onMouseDown={(e) => e.stopPropagation()}>
        <Command label="Global search" shouldFilter={true} loop>
          <div className="flex items-center gap-2 px-3 border-b border-line">
            <Search size={15} className="text-faint" />
            <Command.Input autoFocus value={q} onValueChange={setQ} placeholder="Search 462 schemes, 275 managers, documents, pages…" className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-faint" />
            <Kbd>Esc</Kbd>
          </div>
          <Command.List className="max-h-[60vh] overflow-auto p-1.5 [&_[cmdk-group-heading]]:label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
            <Command.Empty className="px-3 py-6 text-sm text-mute text-center">No funds, managers or documents match “{q}”.</Command.Empty>
            <Command.Group heading="Researched funds">
              {FUNDS.map((f) => (
                <Item key={f.id} value={`${f.name} ${f.fme ?? ""} ${f.strategy ?? ""} ${f.id}`} onSelect={() => run(() => go(`fund-${f.id}`))}>
                  <span className="flex-1 truncate">{f.name}</span><span className="text-2xs text-faint truncate max-w-[180px]">{f.categoryShort} · {f.fme}</span>
                </Item>
              ))}
            </Command.Group>
            {schemes.length > 0 && (
              <Command.Group heading="Register-only schemes">
                {schemes.map((s) => (
                  <Item key={s.sr} value={`reg ${s.name} ${s.sr}`} onSelect={() => run(() => { sessionStorage.setItem("gi:universe-q", s.name); go("universe"); window.dispatchEvent(new Event("gi:universe-q")); })}>
                    <span className="flex-1 truncate">{s.name}</span><span className="text-2xs text-faint">{s.categoryShort} · register only</span>
                  </Item>
                ))}
              </Command.Group>
            )}
            {fmes.length > 0 && (
              <Command.Group heading="Fund managers (FMEs)">
                {fmes.map((m) => (
                  <Item key={m.sr} value={`fme ${m.name}`} onSelect={() => run(() => { sessionStorage.setItem("gi:universe-q", m.name.split(/\s+/).slice(0, 2).join(" ")); go("universe"); window.dispatchEvent(new Event("gi:universe-q")); })}>
                    <span className="flex-1 truncate">{m.name}</span><span className="text-2xs text-faint">{m.type}</span>
                  </Item>
                ))}
              </Command.Group>
            )}
            {docs.length > 0 && (
              <Command.Group heading="Documents">
                {docs.map((d) => (
                  <Item key={d.id} value={`doc ${d.title} ${d.url ?? ""}`} onSelect={() => run(() => { sessionStorage.setItem("gi:doc", d.id); go("sources"); window.dispatchEvent(new Event("gi:doc")); })}>
                    <FileText size={13} className="text-faint" /><span className="flex-1 truncate">{d.title}</span><span className="text-2xs text-faint">{d.type}</span>
                  </Item>
                ))}
              </Command.Group>
            )}
            <Command.Group heading="Go to">
              {NAV.map((n) => (
                <Item key={n.id} value={`page ${n.label}`} onSelect={() => run(() => go(n.id))}>
                  <span className="text-mute">{n.icon}</span><span className="flex-1">{n.label}</span><span className="text-2xs text-faint">G then {n.key}</span>
                </Item>
              ))}
              <Item value="page watchlist saved" onSelect={() => run(() => go("watchlist"))}><Star size={15} className="text-mute" /><span className="flex-1">Watchlist</span></Item>
              <Item value="page settings profile" onSelect={() => run(() => go("settings"))}><User size={15} className="text-mute" /><span className="flex-1">Settings and profile</span></Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}

function Item({ children, value, onSelect }: { children: ReactNode; value: string; onSelect: () => void }) {
  return (
    <Command.Item value={value} onSelect={onSelect} className="flex items-center gap-2 h-9 px-2 rounded-md text-sm cursor-pointer data-[selected=true]:bg-hover aria-selected:bg-hover">
      {children}
    </Command.Item>
  );
}
