# Marketbrief

A responsive web app for a weekday U.S. stock research briefing. It uses Finnhub market/news data, a transparent rules-based ranking, SQLite for local development or Neon Postgres on Vercel, and Resend for email delivery.

## Run locally

1. Use Node.js 20 or newer.
2. Install dependencies:

   ```sh
   npm install
   ```

3. Copy `.env.example` to `.env` and configure provider credentials:

   - `FINNHUB_API_KEY`: Finnhub API token.
   - `RESEND_API_KEY`: Resend API key.
   - `RESEND_FROM_EMAIL`: sender address authorized by your Resend account. Verify a sending domain before sending to subscribers.
   - `DATABASE_URL`: optional locally; use the Neon Postgres connection string on Vercel.
   - `ADMIN_API_KEY`: a strong random value for manually triggering a run.
   - `CRON_SECRET`: a strong random value used to protect the Vercel scheduled-run endpoint.

   Keep `.env` private; it is excluded from version control. Never put provider keys in browser code or commit them.

4. Start the web app and API:

   ```sh
   npm run dev
   ```

   Open <http://localhost:5173>. The API listens on `127.0.0.1:3001` and Vite proxies `/api` requests to it.

For a production-style local run, build and start the Express server:

```sh
npm run build
npm start
```

Local development uses SQLite when `DATABASE_URL` is unset. The local production server serves the built web app and API together.

## Deploy on Vercel

The project is configured for Vercel Functions and Schedules:

1. Import the GitHub repository into Vercel.
2. Add a Neon Postgres database through the Vercel Marketplace and make its `DATABASE_URL` available to Production and Preview environments.
3. Add `FINNHUB_API_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `APP_BASE_URL`, and `CRON_SECRET` as Vercel environment variables. Use the public HTTPS deployment URL for `APP_BASE_URL`, and use a sender on a verified Resend domain for subscribers. Do not use `onboarding@resend.dev` for a public mailing list.
4. Deploy. `vercel.json` serves the Vite build from `dist`, routes `/api/*` to the Express function, and schedules weekday briefings for 8:00 a.m., 1:00 p.m., and 6:00 p.m. America/New_York.

Vercel Hobby schedules can start within a 15-minute window. The scheduled endpoint requires the `CRON_SECRET` environment variable, and Vercel sends it as a bearer token. Later runs update the same day's briefing; email deliveries are deduplicated per subscriber and briefing date, so subscribers receive at most one email per day. `DATABASE_URL` is required on Vercel; SQLite remains a local-development fallback. The function is configured for the Hobby plan's 300-second maximum duration, so monitor the first scheduled run and its delivery results.

## Providers and coverage

- Finnhub's general market-news endpoint supplies broad headlines, and its company-news endpoint supplies ticker-specific stories for symbols in `STOCK_UNIVERSE`.
- The default universe is a configurable set of liquid U.S. stocks. It is not every U.S.-listed company. News and price coverage are limited to the provider's feeds and plan; the app does not claim to read every news source.
- Finnhub quotes provide the latest price and provider-reported daily percentage move. The benchmark panel compares SPY, QQQ, and DIA; the ranking requires SPY.
- The daily screen fetches company news for the configured universe, then quote data for up to 15 news-covered candidates and four benchmarks. The score combines rule-based headline tone (50%), daily performance relative to SPY (35%), and related-headline coverage breadth (15%). Scores below 55 are excluded. The score is a relative research signal—not a probability, price target, or expected return.
- Up to 10 candidates are shown, and fewer may appear when scores are weak or there is not enough linked news or valid quote data. Check original sources and consider risks independently. Historical candles and trading volume are not included in this free-plan implementation.
- Resend sends a confirmation email before a subscriber is activated. Daily email delivery runs at 8:00 a.m. Eastern on weekdays by default. Set `RESEND_FROM_EMAIL` to a verified sender.

Confirm Finnhub and Resend plan limits, data display/redistribution rights, attribution requirements, and applicable email/privacy rules before a public launch.

## API

- `GET /api/status` — provider configuration and schedule.
- `GET /api/briefings/latest` — most recently stored briefing, if one exists.
- `POST /api/subscriptions` — request a subscription confirmation; body: `{"email":"you@example.com"}`.
- `GET /api/subscriptions/verify?token=...` — confirm the address from the verification email.
- `GET /api/subscriptions/unsubscribe?token=...` — show an unsubscribe confirmation page; the user must submit its form.
- `GET /api/cron/daily` — protected Vercel schedule endpoint; requires `Authorization: Bearer <CRON_SECRET>`.
- `POST /api/admin/run` — manually run the daily pipeline. Requires `Authorization: Bearer <ADMIN_API_KEY>`.

Example manual run:

```sh
curl -X POST http://localhost:3001/api/admin/run \
  -H "Authorization: Bearer replace-with-your-admin-key"
```

The local SQLite database is created at `./data/marketbrief.sqlite`. Production Vercel data is stored in Neon Postgres.

## Validation

```sh
npm test
npm run build
```

Briefings are informational research outputs, not personalized investment advice, buy/sell instructions, or guarantees of performance.
