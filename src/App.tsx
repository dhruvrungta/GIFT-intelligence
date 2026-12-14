import { Suspense, useEffect, useRef, useState } from "react";
import { CommandPalette, NAV, Sidebar, Topbar } from "./components/layout/Shell";
import { Skeleton, ToastProvider } from "./components/ui";
import { FUND_BY_ID } from "./lib/data";
import { go, useRoute } from "./lib/router";
import { actions, useStore } from "./lib/store";
import Overview from "./pages/Overview";
import Universe from "./pages/Universe";
import FundProfile from "./pages/FundProfile";
import Compare from "./pages/Compare";
import Portfolio from "./pages/Portfolio";
import Analyst from "./pages/Analyst";
import Sources from "./pages/Sources";
import SettingsPage from "./pages/Settings";
import Watchlist from "./pages/Watchlist";
import Scorecard from "./pages/Scorecard";


export default function App() {
  const route = useRoute();
  const theme = useStore((s) => s.settings.theme);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const gPressed = useRef(0);

  useEffect(() => {
    document.documentElement.classList.toggle("light", theme === "light");
    document.documentElement.classList.toggle("dark", theme !== "light");
  }, [theme]);

  useEffect(() => {
    if (route.page === "fund" && FUND_BY_ID[route.id]) actions.visit(route.id);
    const f = route.page === "fund" ? FUND_BY_ID[route.id]?.name : NAV.find((n) => n.id === route.page)?.label;
    document.title = f ? `${f} · GIFT Intelligence` : "GIFT Intelligence";
  }, [route]);

  // Keyboard: Cmd/Ctrl+K search, "/" search, G then 1-6 to switch screens, Esc closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch((s) => !s); return; }
      if (typing) return;
      if (e.key === "/") { e.preventDefault(); setSearch(true); return; }
      if (e.key.toLowerCase() === "g") { gPressed.current = Date.now(); return; }
      if (Date.now() - gPressed.current < 1200) {
        const n = NAV.find((x) => x.key === e.key);
        if (n) { go(n.id); gPressed.current = 0; }
        if (e.key.toLowerCase() === "w") go("watchlist");
        if (e.key.toLowerCase() === "s") go("scorecard");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  let page;
  switch (route.page) {
    case "overview": page = <Overview />; break;
    case "universe": page = <Universe />; break;
    case "fund": page = <FundProfile id={route.id} key={route.id} />; break;
    case "compare": page = <Compare />; break;
    case "portfolio": page = <Portfolio />; break;
    case "analyst": page = <Analyst />; break;
    case "sources": page = <Sources />; break;
    case "settings": page = <SettingsPage />; break;
    case "watchlist": page = <Watchlist />; break;
    case "scorecard": page = <Scorecard />; break;
  }

  return (
    <ToastProvider>
      <div className="flex h-full">
        <Sidebar mobileOpen={menu} onClose={() => setMenu(false)} />
        <div className="flex-1 min-w-0 flex flex-col h-full">
          <Topbar onMenu={() => setMenu(true)} onSearch={() => setSearch(true)} />
          <main id="main" className="flex-1 overflow-y-auto overflow-x-hidden">
            <Suspense fallback={<div className="p-6"><Skeleton className="h-8 w-60" /></div>}>{page}</Suspense>
          </main>
        </div>
      </div>
      <CommandPalette open={search} setOpen={setSearch} />
    </ToastProvider>
  );
}
