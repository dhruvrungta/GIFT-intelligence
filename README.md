# GIFT Intelligence

[![CI](https://github.com/dhruvrungta/GIFT-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/dhruvrungta/GIFT-intelligence/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178c6)
![React](https://img.shields.io/badge/React-18-61dafb)
![Tests](https://img.shields.io/badge/tests-28%20passing-2ea44f)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

**A research platform for GIFT City (IFSC) funds. It maps the whole IFSCA fund register, profiles every fund with public data, scores them for four investor mandates and makes a pick for each, with a source behind every figure.**

### [Open the live tool →](https://claude.ai/artifact/GM2DdCrd3KADoEzX9SzuV1)

Live tool: https://claude.ai/artifact/GM2DdCrd3KADoEzX9SzuV1

![Market Overview](docs/screenshots/overview.png)

## The question it answers

*Which GIFT City fund should an Indian investor choose?* The answer depends on who is investing, so the tool answers it for four mandates:

| Mandate | Who | Pick (share of 2,000 re-weightings won) |
|---|---|---|
| Retail, resident (LRS) | Resident individual using the USD 250k Liberalised Remittance Scheme | Parag Parikh IFSC S&P 500 FoF (100%) |
| Family office, resident capital | Family office deploying members' LRS or entity capital | Parag Parikh IFSC S&P 500 FoF (65%), with Baroda BNP Paribas GIFT US Small Cap close behind (35%) as a satellite |
| Family office, NRI / offshore | NRI members or an offshore holding vehicle | HDFC India Flexi Cap (56%), narrowly ahead of Parag Parikh India Flexi Cap (44%) |
| Family office, all capital | Both pools | HDFC India Flexi Cap (55%), with eligibility shown per pool |

The full reasoning, with a written reason behind every score, is in the **Scorecard & Pick** screen.

## What's inside

| | |
|---|---|
| **461** schemes | The full IFSCA register (Cat I/II/III AIFs, retail schemes, angel funds) as observed on 11 Dec 2026 |
| **244** fund managers | Every registered fund management entity |
| **75** researched funds | Profiles built from manager documents, the register, and press or aggregator sources, each labelled by source |
| **30** scored funds | The funds with enough public data to score fairly, on six criteria |
| **28** tests | Metrics, data integrity, the AI analyst's tools, and the scoring engine |

## Screens

| Scorecard & Pick | Fund profile |
|---|---|
| ![Scorecard](docs/screenshots/scorecard.png) | ![Fund profile](docs/screenshots/fund-profile.png) |
| **Fund Universe** | **Comparison Studio** |
| ![Universe](docs/screenshots/universe.png) | ![Compare](docs/screenshots/compare.png) |

- **Market Overview** (`#overview`): register KPIs with source and date, category and asset-class distributions, geographic exposure map, manager leaderboard, launch timeline.
- **Fund Universe** (`#universe`): all 461 schemes in a filterable, sortable table with saved views, CSV export and verification badges.
- **Scorecard & Pick** (`#scorecard`): the 30 scored funds ranked per mandate, adjustable weights with presets, and a Monte Carlo robustness test.
- **Fund profile** (`#fund-<id>`): passport, NAV and USD/INR performance against the S&P 500, fees, risk (volatility, Sharpe, Sortino, max drawdown), eligibility and documents.
- **Comparison Studio** (`#compare`): two to five funds side by side, with rule-based insights, indexed NAV, drawdowns and a currency simulator on actual FX.
- **Portfolio Lab** (`#portfolio`): allocation by asset, geography, currency and manager, concentration, correlation and illustrative scenarios.
- **AI Research Analyst** (`#analyst`): Claude answers only through dataset tools, and every citation is checked against what the tools returned.
- **Sources & Documents** (`#sources`): the provenance register, a missing-data dashboard, and the regulatory and tax rules used.

Keyboard: `⌘K` / `Ctrl+K` or `/` to search, `G` then `1`–`6` to switch screens.

## Methodology

**Data rule: nothing is invented.** Every value comes from the research dataset with its source. Missing values show `N/A` with a reason, never zero. Model scores and scenario shocks are labelled as such and never shown as fund data.

Each figure carries a verification label: **Verified** (manager document or IFSCA register), **Unverified** (aggregator or press), **Stale** (more than 45 days old at the snapshot) or **Not public**.

**Scoring.** Each scored fund gets a 0–10 score on six criteria, each with a written reason:

| Criterion | What it measures |
|---|---|
| Returns & track record | USD return over a common window and since launch, adjusted for track-record length |
| Cost | All-in expense ratio including the underlying fund, less a penalty for exit loads |
| Tax efficiency | Fund-level tax drag, US estate-tax exposure, dividend withholding; exemptions for non-residents |
| Access & liquidity | Minimum ticket against the LRS limit, dealing frequency, lock-in |
| Manager quality | Franchise, AUM, the underlying manager's record, completeness of disclosure |
| Portfolio fit | Diversification for an India-heavy portfolio; for institutions, the edge over buying the exposure directly |

Each mandate has default weights (retail weighs cost and access; institutional weighs manager quality and fit). The **robustness** figure re-runs the ranking 2,000 times with every weight randomly perturbed (seeded, so it is reproducible) and reports how often each fund still wins.

**Key finding.** A GIFT City fund of funds beats holding US-listed ETFs directly on US estate-tax exposure, but costs about 0.4% a year more than buying Irish-domiciled UCITS ETFs directly. That trade-off drives the retail pick.

## How AI was used

The research, data pipeline, scoring rationale and app were built with Claude as a working partner, under a strict rule that every figure must trace to a source. Inside the app, the AI Research Analyst can only answer through typed tools over the dataset (`search_funds`, `get_fund`, `get_documents`, `get_rules`, `get_market_stats`), must cite the source ids those tools return, and any id it did not receive is flagged and left out of the sources shown. If the data is missing, it says so instead of estimating.

## Run locally

Requires Node.js 20+ (CI uses 22). Python 3 is needed only to rebuild the dataset.

```bash
git clone https://github.com/dhruvrungta/GIFT-intelligence.git
cd GIFT-intelligence
npm install
npm run dev            # open the URL Vite prints (usually http://localhost:5173)
```

| Command | What it does |
|---|---|
| `npm test` | Runs the 28 tests |
| `npm run typecheck` | TypeScript strict check |
| `npm run build` | Static site in `dist/` |
| `npm run build:single` | One self-contained HTML file in `dist-single/` (this is what the live tool runs) |

The AI analyst uses Claude when the app runs as a claude.ai artifact (the live link above). Run locally, it shows that it is unavailable, and every other feature works offline.

## Project structure

```
src/
  engine/     scoring engine: criteria, mandates, weights, ranking, Monte Carlo robustness, tax
  lib/        types, data access, metrics (pure functions), formatting, local store, router, AI analyst tools, research note
  components/ UI primitives, layout (sidebar, top bar, command palette), charts, fund widgets
  pages/      one file per screen
  data/       dataset.json and scored.json (generated, committed)
scripts/
  build_dataset.py   builds src/data/dataset.json from the research files
  raw/               USD/INR and S&P 500 series used for currency and benchmark charts
tests/
  app.test.ts        metrics, data integrity, analyst tools, research note
  engine.test.ts     weights, mandates, ranking, robustness
```

**Stack:** Vite, React 18, TypeScript, Tailwind CSS, Recharts, TanStack Table, cmdk, d3-geo, Lucide icons. Inter and IBM Plex Mono.

## Data sources

- **IFSCA** fund register and fund management entity directory (observed 11 Dec 2026)
- **Fund managers'** factsheets, offer documents and product pages
- **Aggregators and press** (giftcityfunds.co.in, giftcity360.com, business press), always labelled Unverified
- **USD/INR:** Federal Reserve H.10, via [datasets/exchange-rates](https://github.com/datasets/exchange-rates)
- **S&P 500:** monthly average price, via [datasets/s-and-p-500](https://github.com/datasets/s-and-p-500)

The generated dataset is committed, so the app runs without the original research files (master database workbook, register extract, NAV and tax work files). To rebuild it from those files: `python3 scripts/build_dataset.py <research-dir>`.

## Limitations

- Most GIFT funds launched in 2025–26, so track records are short; only two funds have a usable daily NAV series.
- Fees, AUM and NAV for many funds come from secondary sources and are labelled Unverified.
- Scores are analyst judgements against written rules. They are shown separately from fund data and can be re-weighted in the app.
- This is research, not investment advice.

## License

Code is released under the [MIT License](LICENSE). Fund data comes from the public sources listed above and remains subject to their terms.
