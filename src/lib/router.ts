// Hash router. Routes are plain names (#overview, #fund-ppsp) so they survive hosts that strip paths.
import { useSyncExternalStore } from "react";

export type Route =
  | { page: "overview" } | { page: "universe" } | { page: "compare" } | { page: "portfolio" }
  | { page: "analyst" } | { page: "scorecard" } | { page: "sources" } | { page: "settings" } | { page: "watchlist" }
  | { page: "fund"; id: string };

export function parse(hash: string): Route {
  const h = hash.replace(/^#/, "");
  if (h.startsWith("fund-")) return { page: "fund", id: h.slice(5) };
  const known = ["overview", "scorecard", "universe", "compare", "portfolio", "analyst", "sources", "settings", "watchlist"];
  return { page: (known.includes(h) ? h : "overview") as Exclude<Route["page"], "fund"> } as Route;
}

const sub = (cb: () => void) => { window.addEventListener("hashchange", cb); return () => window.removeEventListener("hashchange", cb); };
export const useRoute = () => parse(useSyncExternalStore(sub, () => window.location.hash));

export function go(to: string) {
  const h = to.startsWith("#") ? to : `#${to}`;
  if (window.location.hash === h) return;
  window.location.hash = h;
  document.getElementById("main")?.scrollTo({ top: 0 });
}
export const fundHref = (id: string) => `#fund-${id}`;
