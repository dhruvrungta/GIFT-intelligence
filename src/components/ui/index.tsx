import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { AlertTriangle, Check, ChevronDown, CircleSlash, Clock, Info, Search, ShieldCheck, X } from "lucide-react";
import type { Verification } from "../../lib/types";
import { fmtDate, host, safeUrl } from "../../lib/format";

export const cx = clsx;

/* ------------------------------------------------------------------ Tooltip */
export function Tip({ content, children, side = "top", className }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom"; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; below: boolean } | null>(null);
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const below = side === "bottom" || r.top < 90;
    setPos({ x: Math.min(Math.max(r.left + r.width / 2, 150), window.innerWidth - 150), y: below ? r.bottom + 6 : r.top - 6, below });
  };
  if (!content) return <>{children}</>;
  return (
    <span ref={ref} className={cx("inline-flex", className)} onMouseEnter={show} onMouseLeave={() => setPos(null)} onFocus={show} onBlur={() => setPos(null)}>
      {children}
      {pos && createPortal(
        <div role="tooltip" className="fixed z-[100] max-w-[300px] rounded-md border border-line bg-bg2 px-2.5 py-1.5 text-xs text-fg shadow-xl pointer-events-none"
          style={{ left: pos.x, top: pos.y, transform: `translate(-50%, ${pos.below ? "0" : "-100%"})` }}>
          {content}
        </div>, document.body)}
    </span>
  );
}

export function InfoTip({ content }: { content: ReactNode }) {
  return (
    <Tip content={content}>
      <button type="button" className="text-faint hover:text-mute" aria-label="More information"><Info size={12} /></button>
    </Tip>
  );
}

/* ------------------------------------------------------------------ Verification */
const VER: Record<Verification, { label: string; cls: string; icon: ReactNode; help: string }> = {
  verified: { label: "Verified", cls: "text-pos border-pos/30 bg-pos/10", icon: <ShieldCheck size={11} />, help: "Taken from a primary source: the manager's own site or document, or the IFSCA register." },
  unverified: { label: "Unverified", cls: "text-warn border-warn/30 bg-warn/10", icon: <AlertTriangle size={11} />, help: "Taken from a secondary aggregator or press report. Not yet confirmed against a manager document." },
  stale: { label: "Stale", cls: "text-mute border-line bg-hover", icon: <Clock size={11} />, help: "The latest observation is more than 45 days older than the research snapshot (11 Dec 2026)." },
  na: { label: "Not public", cls: "text-faint border-line bg-transparent", icon: <CircleSlash size={11} />, help: "Searched the manager's site, the IFSCA register and aggregators; no public figure was found." },
};
export function VBadge({ v, compact }: { v: Verification; compact?: boolean }) {
  const c = VER[v];
  return (
    <Tip content={c.help}>
      <span className={cx("chip", c.cls)}>{c.icon}{!compact && c.label}</span>
    </Tip>
  );
}

/** Missing value: always "N/A" with the reason on hover, never zero or blank. */
export function NA({ why, className }: { why?: string; className?: string }) {
  return (
    <Tip content={why || "Not publicly available. Searched the manager's site, the IFSCA register and secondary aggregators."}>
      <span className={cx("text-faint font-mono text-xs cursor-help", className)}>N/A</span>
    </Tip>
  );
}

export function SourceLink({ src, date, label }: { src: string | null | undefined; date?: string | null; label?: string }) {
  if (!src || /^not publicly available/i.test(src.trim())) return <span className="text-faint text-xs">Source not recorded{date ? ` · ${fmtDate(date)}` : ""}</span>;
  const urls = src.match(/https:\/\/[^\s;,)]+/g) || [];
  const u = safeUrl(urls[0]);
  const secondary = /secondary|giftcityfunds|giftcity360/i.test(src);
  return (
    <span className="text-xs text-mute">
      {u ? <a href={u} target="_blank" rel="noreferrer noopener" className="link">{label || host(u)}</a> : <span>{label || src.slice(0, 80)}</span>}
      {secondary && <span className="text-warn"> · secondary</span>}
      {date && <span> · {fmtDate(date)}</span>}
    </span>
  );
}

/* ------------------------------------------------------------------ Panels, states */
export function Panel({ title, actions, children, className, bodyClass, sub }: { title?: ReactNode; sub?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx("panel flex flex-col min-w-0", className)}>
      {title && (
        <div className="panel-h">
          <div className="min-w-0 flex items-baseline gap-2">
            <h2 className="panel-t truncate shrink-0 max-w-full">{title}</h2>
            {sub && <span className="hidden sm:inline text-xs text-mute truncate">{sub}</span>}
          </div>
          {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
        </div>
      )}
      <div className={cx("min-w-0 flex-1", bodyClass ?? "p-4")}>{children}</div>
    </section>
  );
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6 gap-2">
      {icon && <div className="text-faint mb-1">{icon}</div>}
      <div className="text-sm font-medium text-fg">{title}</div>
      {children && <div className="text-sm text-mute max-w-md">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Callout({ tone = "info", children, title }: { tone?: "info" | "warn" | "neg"; title?: string; children: ReactNode }) {
  const cls = { info: "border-accent/30 bg-accent/5", warn: "border-warn/30 bg-warn/5", neg: "border-neg/30 bg-neg/5" }[tone];
  const ic = { info: <Info size={14} className="text-accent" />, warn: <AlertTriangle size={14} className="text-warn" />, neg: <AlertTriangle size={14} className="text-neg" /> }[tone];
  return (
    <div className={cx("flex gap-2.5 rounded-md border px-3 py-2.5 text-sm", cls)}>
      <div className="pt-0.5 shrink-0">{ic}</div>
      <div className="min-w-0 text-mute">{title && <div className="text-fg font-medium mb-0.5">{title}</div>}{children}</div>
    </div>
  );
}

export function Stat({ label, value, sub, tip }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tip?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="label flex items-center gap-1">{label}{tip && <InfoTip content={tip} />}</div>
      <div className="mt-1 text-xl font-semibold tracking-tight num text-fg">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-mute">{sub}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ Tabs */
export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cx("flex border-b border-line overflow-x-auto", className)}>
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={cx("tab", value === t.id && "tab-on")} onClick={() => onChange(t.id)}>{t.label}</button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, size = "sm" }: { options: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; size?: "sm" | "xs" }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-md border border-line bg-bg2 p-0.5">
      {options.map((o) => (
        <button key={o.id} onClick={() => onChange(o.id)} aria-pressed={value === o.id}
          className={cx("rounded px-2 whitespace-nowrap", size === "sm" ? "h-6 text-xs" : "h-5 text-2xs", value === o.id ? "bg-hover text-fg" : "text-mute hover:text-fg")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Popover / menus */
export function Popover({ trigger, children, align = "left", width = 260, open: ctrlOpen, onOpenChange }: { trigger: (p: { open: boolean; toggle: () => void }) => ReactNode; children: ReactNode | ((close: () => void) => ReactNode); align?: "left" | "right"; width?: number; open?: boolean; onOpenChange?: (o: boolean) => void }) {
  const [inner, setInner] = useState(false);
  const open = ctrlOpen ?? inner;
  const setOpen = useCallback((o: boolean) => { setInner(o); onOpenChange?.(o); }, [onOpenChange]);
  const ref = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; up: boolean }>({ x: 0, y: 0, up: false });
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const x = align === "right" ? Math.max(8, r.right - width) : Math.min(r.left, window.innerWidth - width - 8);
    const up = r.bottom + 320 > window.innerHeight && r.top > 340;
    setPos({ x, y: up ? r.top - 4 : r.bottom + 4, up });
  }, [open, align, width]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onScroll = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); window.removeEventListener("scroll", onScroll, true); };
  }, [open, setOpen]);
  const close = () => setOpen(false);
  return (
    <div ref={ref} className="relative inline-flex">
      {trigger({ open, toggle: () => setOpen(!open) })}
      {open && createPortal(
        <div ref={pop} className="fixed z-[90] rounded-lg border border-line bg-bg2 shadow-2xl shadow-black/40"
          style={{ left: pos.x, top: pos.y, width, transform: pos.up ? "translateY(-100%)" : undefined }}>
          {typeof children === "function" ? children(close) : children}
        </div>, document.body)}
    </div>
  );
}

export function MenuItem({ icon, children, onClick, danger, hint }: { icon?: ReactNode; children: ReactNode; onClick: () => void; danger?: boolean; hint?: ReactNode }) {
  return (
    <button onClick={onClick} className={cx("w-full flex items-center gap-2 px-3 h-8 text-sm text-left hover:bg-hover", danger ? "text-neg" : "text-fg")}>
      {icon && <span className="text-mute">{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      {hint && <span className="text-2xs text-faint">{hint}</span>}
    </button>
  );
}

/** Multi-select filter with search; options carry counts from the current dataset. */
export function MultiSelect({ label, options, value, onChange, width = 280 }: { label: string; options: { value: string; count?: number; label?: string }[]; value: string[]; onChange: (v: string[]) => void; width?: number }) {
  const [q, setQ] = useState("");
  const shown = options.filter((o) => (o.label ?? o.value).toLowerCase().includes(q.toLowerCase()));
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <Popover width={width} trigger={({ toggle: t, open }) => (
      <button onClick={t} className={cx("btn btn-sm", value.length && "border-accent/60 text-fg", open && "bg-hover")}>
        {label}{value.length > 0 && <span className="num text-accent">{value.length}</span>}<ChevronDown size={12} className="text-mute" />
      </button>
    )}>
      <div className="p-2 border-b border-line">
        <div className="relative">
          <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-faint" />
          <input autoFocus className="input h-7 pl-7 text-xs" placeholder={`Filter ${label.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div className="max-h-64 overflow-auto py-1">
        {shown.length === 0 && <div className="px-3 py-2 text-xs text-mute">No matches</div>}
        {shown.map((o) => (
          <label key={o.value} className="flex items-center gap-2 px-3 h-7 text-sm hover:bg-hover cursor-pointer">
            <Checkbox checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
            <span className="flex-1 truncate" title={o.label ?? o.value}>{o.label ?? o.value}</span>
            {o.count !== undefined && <span className="num text-2xs text-faint">{o.count}</span>}
          </label>
        ))}
      </div>
      {value.length > 0 && (
        <div className="border-t border-line p-1.5 flex justify-end"><button className="btn btn-ghost btn-sm" onClick={() => onChange([])}>Clear</button></div>
      )}
    </Popover>
  );
}

export function Checkbox({ checked, onChange, indeterminate, label }: { checked: boolean; onChange: () => void; indeterminate?: boolean; label?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={indeterminate ? "mixed" : checked} aria-label={label} onClick={(e) => { e.stopPropagation(); onChange(); }}
      className={cx("w-3.5 h-3.5 shrink-0 rounded-[3px] border flex items-center justify-center", checked || indeterminate ? "bg-accent border-accent text-white" : "border-faint bg-transparent")}>
      {checked && <Check size={10} strokeWidth={3} />}
      {!checked && indeterminate && <span className="w-2 h-0.5 bg-white" />}
    </button>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={cx("relative w-8 h-[18px] rounded-full transition-colors", checked ? "bg-accent" : "bg-line")}>
      <span className={cx("absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all", checked ? "left-[16px]" : "left-[2px]")} />
    </button>
  );
}

/* ------------------------------------------------------------------ Dialog */
export function Dialog({ open, onClose, title, children, width = 520, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: number; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-start justify-center pt-[10vh] px-4 bg-black/55" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" className="w-full rounded-lg border border-line bg-bg2 shadow-2xl" style={{ maxWidth: width }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between h-11 px-4 border-b border-line">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close"><X size={14} /></button>
        </div>
        <div className="p-4 max-h-[70vh] overflow-auto">{children}</div>
        {footer && <div className="flex justify-end gap-2 px-4 py-3 border-t border-line">{footer}</div>}
      </div>
    </div>, document.body);
}

/** Prompt for a name (used for saving filters, comparisons, chats). */
export function NameDialog({ open, onClose, title, initial, onSave }: { open: boolean; onClose: () => void; title: string; initial: string; onSave: (n: string) => void }) {
  const [v, setV] = useState(initial);
  useEffect(() => { if (open) setV(initial); }, [open, initial]);
  const submit = () => { if (v.trim()) { onSave(v.trim()); onClose(); } };
  return (
    <Dialog open={open} onClose={onClose} title={title} width={420}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={submit} disabled={!v.trim()}>Save</button></>}>
      <label className="label">Name</label>
      <input autoFocus className="input mt-1.5" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} />
    </Dialog>
  );
}

/* ------------------------------------------------------------------ Toasts */
type Toast = { id: number; text: ReactNode; tone: "info" | "pos" | "warn" | "neg" };
const ToastCtx = createContext<(t: ReactNode, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: ReactNode, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-3), { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 3600);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      {createPortal(
        <div className="fixed bottom-4 right-4 z-[120] flex flex-col gap-2 items-end" aria-live="polite">
          {items.map((t) => (
            <div key={t.id} className={cx("rounded-md border bg-bg2 px-3 py-2 text-sm shadow-xl max-w-sm",
              { info: "border-line", pos: "border-pos/40", warn: "border-warn/40", neg: "border-neg/40" }[t.tone])}>
              {t.text}
            </div>
          ))}
        </div>, document.body)}
    </ToastCtx.Provider>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-flex items-center h-[18px] px-1 rounded border border-line bg-bg text-2xs font-mono text-mute">{children}</kbd>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} />;
}
