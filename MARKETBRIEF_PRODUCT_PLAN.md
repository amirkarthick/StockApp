# Marketbrief: Product Positioning, Landing Page & Roadmap (Revised)

**Positioning:** *AI-powered investment research and intelligence platform — without the black box.*

> Last synced with the live codebase: **Dec 30, 2026** (`100` liquid U.S. equities screened daily).

---

## 1. Strategic Differentiators

Instead of competing directly with enterprise research terminals (e.g., AlphaSense, Hebbia) or opaque retail "AI stock pickers," Marketbrief stands out on three pillars:

1. **Transparent, Auditable Scoring:** Every signal score links directly to the published formula and component weights (`50 / 35 / 15`).
2. **Noise-Filtered Daily Synthesis:** A fast morning read highlighting liquid U.S. equities moving relative to `SPY` **and** their Sector ETF — stripped of passing-mention false positives and syndicated duplicates.
3. **Clear Boundaries:** Scores are explicitly framed as research signals (not probabilities or financial advice).

---

## 2. Published Scoring Formula (Live)

```text
score = round(tone * 0.50 + market * 0.35 + coverage * 0.15)
```

| Factor | Weight | Range | Formula | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Headline tone** | 50% | `10–90` *(50 neutral)* | `clamp(50 + ((pos - neg) / (pos + neg + 2)) * 40, 10, 90)` | Gemini context-aware sentiment runs first (handling negation, framing, and new terms); keyword lists remain as a transparent fallback. |
| **Relative move vs SPY** | 35% | `0–100` *(50 neutral)* | `clamp(50 + (stock% - SPY%) * 4, 0, 100)` | Symmetric momentum score; saturates at ±12.5 pp vs. `SPY`. |
| **Headline coverage** | 15% | `0–100` | `clamp(articleCount * 14, 0, 100)` | Zero floor so no news scores `0`; saturates around 7–8 articles. |

* **Shortlist Cutoff:** `MIN THRESHOLD: 55/100`

---

## 3. Phased Product Roadmap & Status

### Phase 1: Signal Polish — *Shipped*
- [x] Smoothed scoring formula (`+2` tone smoothing, `0–100` coverage)
- [x] Batched **Gemini context-aware sentiment** with keyword fallback
- [x] **1-sentence thesis** on every stock card (generated in the same Gemini pass)
- [x] Readable **Eastern Time (`ET`)** timestamps with Market open/closed badge
- [x] Cross-card article deduplication & direct ticker/company alias matching
- [x] Specific, headline-cited **Risks to review** (zero boilerplate)

### Phase 2: Catalyst & Context Depth — *Shipped / Active*
- [x] **Upcoming earnings calendar** strip + 4-quarter EPS surprise mini cards
- [x] **Sector ETF benchmarking** alongside `SPY` (`XLK`, `SMH`, `XLF`, `XLV`, `XLY`, `XLE`, `XLI`, `XLC`)
- [x] **Analyst consensus** (`Buy / Hold / Sell` counts via Finnhub `/stock/recommendation`)
- [x] Postgres archive saving daily snapshots (`briefings`) + all 3 intraday runs (`briefing_runs`: `8 AM / 1 PM / 6 PM ET`)
- [x] **History (`/history`)** Daily & Monthly views with hybrid SVG charts, **Track Our Picks Scorecard**, mobile card layout, and CSV export
- [x] **Fundamentals snapshot** (`Market cap`, `P/E`, `Forward P/E`, `P/S`, `Div. yield`, `Rev. growth`, `Net margin`, `ROE`, `Debt/Equity`, `Beta`, `52W range`, `50/200DMA`)
- [x] **7-day signal score sparkline** directly on cards

### Phase 3: Full Intelligence Platform — *In Progress*
- [x] Automated weekday **Brevo HTML email digest** (1 morning email ~8 AM ET; web refreshes 3×/day) + `List-Unsubscribe` header
- [x] **Grounded Q&A** (`Marketbrief AI` floating widget + Research Drawer panel with full daily context & cached 1-year rolling rollup)
- [x] **Side-by-side Compare mode** with shareable `/?compare=` links
- [x] **Admin dashboard (`/admin`)** with `ADMIN_PASSWORD` HTTP-only session cookie
- [x] Expanded coverage universe from `39` to **`100`** liquid U.S. stocks (with staged batching, caching, and 429 retry backoff) + lookup for **any** U.S. ticker
- [x] **Official SEC EDGAR filings digest** (`8-K`, `10-Q` & `10-K` direct links & descriptions)
- [x] **Public hero copy refresh** (*"without the black box"* + trust strip)
- [x] **Smart watchlist email alerts** (subscriber-token `/api/subscriptions/alerts` preferences + highlighted alert card in morning digest)
- [ ] **Primary-inbox email upgrade** (Gmail SMTP or authenticated custom domain in Brevo)
