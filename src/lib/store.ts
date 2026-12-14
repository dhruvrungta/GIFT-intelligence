// Small persisted state store: watchlist, comparison set, saved filters and comparisons, recent items,
// portfolio, notification read-state and settings. Saved to localStorage when the browser allows it,
// otherwise kept in memory for the session.
import { useSyncExternalStore } from "react";

export interface SavedFilter { id: string; name: string; state: UniverseFilters; created: string }
export interface SavedComparison { id: string; name: string; funds: string[]; created: string }
export interface UniverseFilters {
  q: string;
  category: string[];
  fme: string[];
  assetClass: string[];
  geography: string[];
  currency: string[];
  eligibility: string[];
  research: string[];
  liquidity: string[];
  status: string[];
  minMax: number | null;
  inceptionFrom: string;
  watchOnly: boolean;
}
export const EMPTY_FILTERS: UniverseFilters = {
  q: "", category: [], fme: [], assetClass: [], geography: [], currency: [], eligibility: [], research: [], liquidity: [], status: [],
  minMax: null, inceptionFrom: "", watchOnly: false,
};

export interface Holding { id: string; weight: number }
export interface Settings { theme: "dark" | "light"; density: "compact" | "comfortable"; profileName: string; riskFree: number; sidebarCollapsed: boolean; baseCcy: "USD" | "INR" }

export interface State {
  watchlist: string[];
  compare: string[];
  recent: { id: string; at: string }[];
  savedFilters: SavedFilter[];
  savedComparisons: SavedComparison[];
  portfolio: Holding[];
  readNotes: string[];
  settings: Settings;
  analystHistory: { id: string; title: string; at: string; messages: ChatMsg[] }[];
  analystSaved: { id: string; text: string; sources: string[]; at: string }[];
}
export interface ChatCitation { id: string; title: string; url: string | null; type: string; date: string | null; retrieved: string | null; verification: string; excerpts: string[]; page: string }
export interface ChatMsg { role: "user" | "assistant"; content: string; sources?: string[]; citations?: ChatCitation[]; invalid?: string[]; error?: boolean }

const KEY = "gift-intel:v1";
const DEFAULT: State = {
  watchlist: ["ppsp", "hflx"],
  compare: [],
  recent: [],
  savedFilters: [],
  savedComparisons: [],
  portfolio: [],
  readNotes: [],
  settings: { theme: "dark", density: "compact", profileName: "Analyst", riskFree: 0, sidebarCollapsed: false, baseCcy: "USD" },
  analystHistory: [],
  analystSaved: [],
};

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return { ...DEFAULT, ...s, settings: { ...DEFAULT.settings, ...(s.settings || {}) } };
    }
  } catch { /* storage unavailable */ }
  return DEFAULT;
}

let state: State = load();
const subs = new Set<() => void>();

export function getState() { return state; }
export function setState(fn: (s: State) => Partial<State>) {
  state = { ...state, ...fn(state) };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (cb) => { subs.add(cb); return () => subs.delete(cb); },
    () => sel(state),
  );
}

const uid = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();

export const actions = {
  toggleWatch(id: string) {
    setState((s) => ({ watchlist: s.watchlist.includes(id) ? s.watchlist.filter((x) => x !== id) : [...s.watchlist, id] }));
  },
  toggleCompare(id: string): "added" | "removed" | "full" {
    const s = getState();
    if (s.compare.includes(id)) { setState((x) => ({ compare: x.compare.filter((y) => y !== id) })); return "removed"; }
    if (s.compare.length >= 5) return "full";
    setState((x) => ({ compare: [...x.compare, id] }));
    return "added";
  },
  setCompare(ids: string[]) { setState(() => ({ compare: ids.slice(0, 5) })); },
  visit(id: string) {
    setState((s) => ({ recent: [{ id, at: now() }, ...s.recent.filter((r) => r.id !== id)].slice(0, 12) }));
  },
  saveFilter(name: string, f: UniverseFilters) {
    setState((s) => ({ savedFilters: [...s.savedFilters, { id: uid(), name, state: f, created: now() }] }));
  },
  deleteFilter(id: string) { setState((s) => ({ savedFilters: s.savedFilters.filter((x) => x.id !== id) })); },
  saveComparison(name: string, funds: string[]) {
    setState((s) => ({ savedComparisons: [...s.savedComparisons, { id: uid(), name, funds, created: now() }] }));
  },
  deleteComparison(id: string) { setState((s) => ({ savedComparisons: s.savedComparisons.filter((x) => x.id !== id) })); },
  addHolding(id: string) {
    setState((s) => (s.portfolio.some((h) => h.id === id) ? {} : { portfolio: [...s.portfolio, { id, weight: 0 }] }));
  },
  removeHolding(id: string) { setState((s) => ({ portfolio: s.portfolio.filter((h) => h.id !== id) })); },
  setWeight(id: string, w: number) { setState((s) => ({ portfolio: s.portfolio.map((h) => (h.id === id ? { ...h, weight: w } : h)) })); },
  setPortfolio(p: Holding[]) { setState(() => ({ portfolio: p })); },
  markRead(ids: string[]) { setState((s) => ({ readNotes: [...new Set([...s.readNotes, ...ids])] })); },
  settings(p: Partial<Settings>) { setState((s) => ({ settings: { ...s.settings, ...p } })); },
  saveChat(id: string, title: string, messages: ChatMsg[]) {
    setState((s) => ({ analystHistory: [{ id, title, at: now(), messages }, ...s.analystHistory.filter((h) => h.id !== id)].slice(0, 30) }));
  },
  deleteChat(id: string) { setState((s) => ({ analystHistory: s.analystHistory.filter((h) => h.id !== id) })); },
  saveAnswer(text: string, sources: string[]) {
    setState((s) => ({ analystSaved: [{ id: uid(), text, sources, at: now() }, ...s.analystSaved] }));
  },
  deleteAnswer(id: string) { setState((s) => ({ analystSaved: s.analystSaved.filter((x) => x.id !== id) })); },
  reset() { setState(() => ({ ...DEFAULT })); },
};
export { uid };
