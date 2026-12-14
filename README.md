# GIFT Intelligence

**Live tool:** https://claude.ai/artifact/GM2DdCrd3KADoEzX9SzuV1

Institutional research platform for GIFT City (IFSC) funds: the full IFSCA fund register, researched fund profiles, comparison, portfolio analysis, an AI research analyst that cites its sources, and a provenance register for every figure.

**Data rule:** nothing is invented. Every value comes from the research dataset with its source; missing values show `N/A` with a reason, never zero. Model scores and scenario shocks are labelled and never appear as fund data.

## Screens

| Route | Screen |
|---|---|
| `#overview` | Market Overview: register KPIs (with source and observation date), distributions, geographic exposure map, FME leaderboard, launch timeline, research coverage, recent updates |
| `#universe` | Fund Universe: all 462 schemes, TanStack table with 10 filters, sorting, pagination, column visibility, saved views, multi-select, compare / portfolio / watch / CSV export, verification badges |
| `#scorecard` | Scorecard & Pick: the Project 2 answer. 30 scored funds ranked for four investor mandates (retail LRS, family office resident / offshore / all), live weights with presets, written reason behind every score, Monte Carlo robustness (2,000 re-weightings), CSV export |
| `#fund-<id>` | Fund profile: passport + Overview, Performance (NAV chart, USD/INR, S&P 500 overlay, rolling, monthly), Portfolio, Fees, Risk (vol, Sharpe, Sortino, max DD), Eligibility, Documents; research note and document list downloads |
| `#compare` | Comparison Studio (2–5 funds): rule-based insights, indexed NAV, drawdown, returns, risk/return scatter, costs, currency simulator on actual FX, side-by-side table, saved comparisons |
| `#portfolio` | Portfolio Lab: weights, rebalance, allocation by asset / geography / currency / sector / liquidity / manager, concentration, historical series where data exists, correlation, editable illustrative scenarios, list of what cannot be computed |
| `#analyst` | AI Research Analyst: history / saved / context and uploads, chat, sources panel with excerpts; Claude answers only through dataset tools and every citation is validated |
| `#sources` | Sources & Documents: provenance register, missing-data dashboard, regulatory and tax rules |
| `#watchlist`, `#settings` | Watchlist, theme, density, risk-free rate, shortcuts, workspace export/reset |

Keyboard: `⌘K`/`Ctrl+K` or `/` search, `G` then `1`–`6` to switch screens, `G W` watchlist, `Esc` closes.

## Stack

Vite + React 18 + TypeScript, Tailwind CSS (design tokens as CSS variables, dark default and light theme), Lucide icons, Recharts, TanStack Table, cmdk, d3-geo + world-atlas. Inter and IBM Plex Mono with tabular numerals.

```
src/
  lib/        types, data access, metrics (pure), formatting, store (localStorage), router, platform (downloads / Claude), analyst tools, research note
  components/ ui primitives, layout (sidebar, top bar, command palette), charts, fund widgets
  pages/      Overview, Universe, FundProfile, Compare, Portfolio, Analyst, Sources, Watchlist, Settings
  data/       dataset.json (generated)
scripts/build_dataset.py   builds src/data/dataset.json from the research files
tests/app.test.ts          metrics, data integrity, analyst tool and research-note tests
tests/engine.test.ts       scoring engine: weights, mandates, ranking, robustness
```

## Data pipeline

`python3 scripts/build_dataset.py <research-dir>` reads these inputs (never writes them) and regenerates `src/data/dataset.json`:

- `GIFT_City_Fund_Master_Database.xlsx` (universe, FMEs, financials, eligibility, fees, holdings, tax, source register, gaps)
- `work/recs.jsonl`, `work/gcf_perf.json`, `work/tax.tsv`, `ifsca_directory_2026-12-11.csv`
- Project 2 scores (`app/data/funds.json`)
- `scripts/raw/fx_daily.csv`: USD/INR, Federal Reserve H.10 via github.com/datasets/exchange-rates
- `scripts/raw/spx_monthly.csv`: S&P 500 monthly average price via github.com/datasets/s-and-p-500

Verification labels: **Verified** (manager document or IFSCA register), **Unverified** (aggregator or press), **Stale** (latest observation > 45 days before the snapshot), **Not public**.

## Run locally

Requires Node.js 20+ (CI uses 22). Python 3 is only needed to rebuild the dataset.

```bash
git clone https://github.com/dhruvrungta/GIFT-intelligence.git
cd GIFT-intelligence
npm install
npm run dev            # open the local URL Vite prints (usually http://localhost:5173)
npm test               # 28 tests (metrics, data integrity, analyst tools, scoring engine)
npm run typecheck
npm run build          # static site in dist/
npm run build:single   # one self-contained HTML file in dist-single/
```

The generated dataset (`src/data/dataset.json`, `src/data/scored.json`) is committed, so the app runs without the research files. The source research files (master database workbook, IFSCA directory extract, NAV and tax work files) are not in this repository; `npm run data` only applies if you have them locally.

The AI analyst uses the host's Claude capability when available (the claude.ai artifact linked above); elsewhere it shows that it is unavailable, and every other feature works offline.

CI (`.github/workflows/ci.yml`) runs typecheck, tests and build on every push.
