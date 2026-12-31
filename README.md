# Marketbrief

**AI-powered investment research and intelligence — without the black box.**

Marketbrief is a free, transparent daily stock research web app and email briefing that screens **100 liquid U.S. large-cap stocks** (plus on-demand lookup for any U.S. ticker). It refreshes **3× every weekday** (`8:00 AM`, `1:00 PM`, and `6:00 PM ET`) on the web and delivers one calm morning email digest (~`8:00 AM ET`) with optional smart watchlist alerts.

🌐 **Live app:** https://market-brief-ai.vercel.app/

> Informational research companion only — not financial advice, buy/sell instructions, or a guarantee of returns.

---

## Tech Stack & How It's Used

| Layer | Technology | How it's used |
| :--- | :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite | Responsive SPA with Light/Dark sage-charcoal theme, mobile bottom navigation (`≤ 640px`), inline SVG charts & sparklines, URL routing (`/`, `/history`, `/methodology`, `/admin`), and React Error Boundary. |
| **Backend API** | Node.js 20+, Express 5, TypeScript | REST API with Helmet security headers, rate limiting (`express-rate-limit`), HMAC HTTP-only admin cookies, and CSV export (`UTF-8 BOM` + formula-injection protection). |
| **Database** | **Neon Postgres** (production) · **SQLite** via `better-sqlite3` (local dev) | Dual adapter (`server/db.ts`) storing daily briefings, intraday runs (`morning` / `midday` / `evening`), subscribers + watched tickers, delivery deduplication, and 14-day AI call logs. |
| **AI Model** | **Google Gemini** (`gemini-3.5-flash-lite`, backup `gemini-3.5-flash`) | Batched **context-aware headline sentiment + 1-sentence thesis** during each briefing (with exponential backoff, backup model fallback, and keyword fallback). Also powers grounded Q&A via **Marketbrief AI** chat and the Research Drawer. |
| **Market & News Data** | **Finnhub API** | General & company news, real-time quotes, broad benchmarks (`SPY`, `QQQ`, `DIA`, `IWM`), sector ETFs (`XLK`, `SMH`, `XLF`, `XLV`, `XLY`, `XLE`, `XLI`, `XLC`), fundamentals, 4Q EPS surprises, upcoming earnings calendar, and analyst consensus (`Buy / Hold / Sell`). Uses staged batching (20 tickers/batch), 429 retry backoff, and in-memory caching. |
| **Regulatory Filings** | **SEC EDGAR** *(free, no API key)* | Pulls the latest 6 official `10-K`, `10-Q`, and `8-K` filings directly from `sec.gov` inside the Research Drawer. |
| **Email Delivery** | **Brevo HTTPS REST API** *(primary)* · **Resend** *(fallback)* | Double opt-in confirmation emails, daily styled HTML digests with `List-Unsubscribe` headers, and passwordless smart watchlist alert highlights. |
| **Hosting & Scheduling** | **Vercel** (Functions & Schedules) | Hosts static Vite `dist/` assets, runs scheduled weekday briefings (`0 8,13,18 * * 1-5` ET), and stays within the Hobby plan's 12-function limit via **3 consolidated serverless functions** (`api/[...path].ts`, `api/cron/daily.ts`, `api/admin/run.ts`). |

---

## Published Scoring Formula

Every shortlisted stock (`MIN THRESHOLD: 55/100`) is scored transparently in code (`server/methodology.ts`):

```text
score = round(tone * 0.50 + market * 0.35 + coverage * 0.15)
```

| Factor | Weight | Range | How it's computed |
| :--- | :--- | :--- | :--- |
| **Headline tone** | **50%** | `10–90` *(50 neutral)* | **Primary:** AI Model reads matched headlines/summaries in context to handle negation, framing, and guidance shifts. **Fallback:** `clamp(50 + ((pos - neg) / (pos + neg + 2)) * 40, 10, 90)` using published keyword lists. |
| **Relative move vs SPY** | **35%** | `0–100` | `clamp(50 + (stock% - SPY%) * 4, 0, 100)` using live Finnhub quotes. |
| **Headline coverage** | **15%** | `0–100` | `clamp(articleCount * 14, 0, 100)` across deduplicated, directly matched articles. |

The AI Model only interprets headline tone and drafts the 1-sentence thesis/drivers; final weights and ranking math are always computed deterministically in code.

---

## Key Features

- **Daily Top 10 Ranked Signals:** Screened from **100 liquid U.S. large-caps** with rank-change badges (`↑ 2`, `↓ 1`, `New`), 7-day score sparklines, sector strip, and upcoming earnings strip.
- **Ticker Research Drawer:** Click any ticker (or look up *any* U.S. symbol) for valuation/fundamentals (`P/E`, `Forward P/E`, `P/S`, `ROE`, `Beta`, `52W range`, `50/200DMA`), Sector ETF spread, analyst consensus, 4Q EPS surprise cards, SEC EDGAR filings, pre-buy checklist, thesis notes (`localStorage`), and position sizing helper.
- **History (`/history`):** Daily & Monthly archive views with hybrid inline SVG charts, calendar heatmap, **Track Our Picks Scorecard**, mobile card layout, and CSV/Excel export.
- **Side-by-Side Compare:** Compare tickers with shareable `/?compare=` links.
- **Grounded AI Q&A (`Marketbrief AI`):** Floating chat widget + Research Drawer panel grounded strictly in today's briefing, intraday runs, last 7 days, a cached **1-year rolling rollup**, and live Finnhub fundamentals.
- **Smart Watchlist Email Alerts:** Passwordless self-service link (`/api/subscriptions/alerts?token=...`) in the confirmation page and email footer. Highlight up to 15 tickers in the morning digest whenever they shortlist, appear in the screen, or move `±3%`.
- **Admin Dashboard (`/admin`):** `ADMIN_PASSWORD` HTTP-only cookie login with subscriber management (KPIs, add/pause/activate/remove), manual briefing trigger, and a **14-day AI Logs** tab capturing model name, latency, token usage, input payload, and output (capped at 64 KB each; API keys and emails are never logged).

---

## Data Retention

| Table | Retention | Purpose |
| :--- | :--- | :--- |
| `briefings` | **Forever** | Daily snapshots for `/history`, Scorecard, and CSV exports. |
| `briefing_runs` | **Forever** | Intraday `morning` / `midday` / `evening` snapshots. |
| `subscribers`, `deliveries` | **Forever** | Active/paused subscribers, watched tickers, and 1-email/day deduplication. |
| `ai_logs` | **14 days** *(auto-pruned)* | Audit trail of Gemini sentiment and Ask AI calls in `/admin`. |

---

## Run Locally

1. Requires **Node.js 20+**.
2. Install dependencies:

   ```sh
   npm install
   ```

3. Copy `.env.example` to `.env` and fill in your credentials (never commit `.env`):
   - `FINNHUB_API_KEY` — Finnhub market & news token
   - `GEMINI_API_KEY` — Google Gemini API key (optional; falls back to keywords without it)
   - `GEMINI_MODEL` *(optional)* — defaults to `gemini-3.5-flash-lite`
   - `GEMINI_FALLBACK_MODEL` *(optional)* — defaults to `gemini-3.5-flash`
   - `BREVO_API_KEY` + `BREVO_FROM_EMAIL` — primary email provider *(or `RESEND_API_KEY` + `RESEND_FROM_EMAIL`)*
   - `DATABASE_URL` — optional locally (uses `./data/marketbrief.sqlite` when unset); required on Vercel (Neon Postgres)
   - `APP_BASE_URL` — `http://localhost:5173` locally, `https://market-brief-ai.vercel.app` in production
   - `ADMIN_PASSWORD` — password for `/admin` web login
   - `ADMIN_API_KEY` — bearer token for API-triggered runs (`POST /api/admin/run`)
   - `CRON_SECRET` — bearer token protecting `GET /api/cron/daily`

4. Start dev servers (Vite on `:5173`, Express API on `:3001`):

   ```sh
   npm run dev
   ```

5. Production-style local build:

   ```sh
   npm run build
   npm start
   ```

---

## API Endpoints

- `GET /api/status` — provider config, schedule, and universe count
- `GET /api/briefings/latest` — latest published briefing (+ rank deltas & 7-day history)
- `GET /api/briefings/history` — daily/monthly archive & intraday `briefing_runs`
- `GET /api/stocks/metrics` — Finnhub fundamentals, earnings calendar, analyst consensus, and SEC EDGAR filings
- `POST /api/ask` — grounded Q&A via Gemini (rate-limited)
- `POST /api/subscriptions` — start double opt-in email subscription
- `GET /api/subscriptions/verify?token=...` — confirm email & send welcome briefing
- `GET|POST /api/subscriptions/alerts` — manage smart watchlist alert tickers
- `GET|POST /api/subscriptions/unsubscribe` — unsubscribe confirmation flow
- `GET /api/cron/daily` — Vercel scheduled briefing run (`Bearer <CRON_SECRET>`)
- `GET|POST /api/admin/*` — session-protected subscriber management, manual run, and 14-day AI logs

---

## Validation

```sh
npm run build   # tsc -b && tsc -p tsconfig.server.json && vite build
npm test        # 14 server unit tests (scoring, AI sentiment, DB, company lookup)
```

See [MARKETBRIEF_PRODUCT_PLAN.md](MARKETBRIEF_PRODUCT_PLAN.md) for the product positioning and shipped roadmap.
