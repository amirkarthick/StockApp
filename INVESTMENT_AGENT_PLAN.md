# Daily U.S. Stock Insights — Product and Build Plan

## 1. Product goal

Build a web app that reviews broad, licensed U.S. market and news coverage, then publishes and emails one daily briefing with up to 10 ranked U.S.-listed stock ideas worth researching. Each idea must explain **why it ranked**, cite the evidence and its date, and disclose important risks and uncertainty.

The app cannot cover literally every news source; it must document provider coverage and disclose data gaps. It is an informational research tool, not a promise of returns or a substitute for a user's own research or professional financial advice.

## 2. MVP scope

### Included

- U.S.-listed common stocks, using a defined and documented eligible-stock universe.
- One briefing email per subscriber per scheduled day. Initial schedule: weekdays at 8:00 a.m. U.S. Eastern Time; make the time configurable if straightforward.
- A web dashboard showing the latest briefing, generation time, data freshness, and supporting sources.
- Up to 10 ranked stock ideas per briefing, selected using both current market conditions and news, with a clear explanation for each. Publish fewer when evidence is weak rather than filling the list.
- A simple subscription/settings flow, including email verification and unsubscribe.
- A record of prior briefings so users can compare daily updates.

### Not included in the first release

- Trade execution, brokerage connections, or portfolio management.
- Intraday alerts, paid subscriptions, or a mobile app.
- Claims that a stock is guaranteed to rise or is suitable for every investor.

## 3. Daily briefing content

For each selected stock, include:

1. **Company name, ticker, and current/most recent price** with quote timestamp and market-data delay disclosure.
2. **Why it ranked:** two or three specific, evidence-backed factors from company news and market conditions, such as an earnings or guidance change, unusual price/volume movement, sector context, or broader market trend.
3. **Supporting evidence:** linked sources, publication timestamps, and relevant market-data observations.
4. **What could go wrong:** material risks, contrary evidence, and uncertainty. Avoid one-sided promotional language.
5. **Time horizon and context:** explain whether the observation is short-term news or a longer-term company signal; do not imply a guaranteed entry point.
6. **Method and caveats:** brief description of the screening rationale and any limitations in the available data.

The email should also have a market overview, briefing date, data-as-of time, a brief note on source coverage, and a link to the full dashboard. If data is stale, incomplete, or the screening finds fewer than 10 sufficiently supported ideas, say so explicitly rather than inventing or forcing picks.

## 4. User experience

- Landing/dashboard page presents the newest completed briefing and its generation time.
- Each stock card makes the rationale, risks, and source links easy to scan.
- A methodology page explains the deterministic ranking process and distinguishes market facts from rule-based interpretation.
- Email settings show the delivery schedule and provide a working unsubscribe option.
- Email and dashboard use consistent content; the dashboard remains available if delivery fails.

## 5. Daily system workflow

1. **Schedule a run** on weekdays at the configured Eastern Time delivery time, accounting for daylight saving time.
2. **Collect data** from licensed market-data, general-news, and company-news providers for the eligible U.S.-listed universe. Define what each feed covers; do not imply it includes every source or story.
3. **Validate inputs:** check timestamps, missing fields, duplicates, symbol mappings, and provider errors. Mark delayed or stale data and coverage gaps.
4. **Screen and rank candidates** with explicit, testable criteria that combine company news, price/volume behavior, sector moves, and broader market conditions. Keep the criteria and evidence used for each ranking.
5. **Generate explanations** from retrieved evidence and computed signals. Any future language-model summaries must not invent prices, events, metrics, or citations.
6. **Verify output:** check that each claim is supported by stored evidence; remove unsupported claims and reject malformed or misleading briefings.
7. **Persist the briefing** and its source/evidence records before delivery.
8. **Send one email** to each active subscriber, recording delivery status and avoiding duplicate sends on retries.
9. **Monitor the run:** alert the operator on data, generation, or email failures; show users the last successful briefing and its age.

## 6. Initial stock-selection approach

Start with a transparent screening and ranking pipeline rather than asking an AI model to freely choose stocks. The first implementation fetches Finnhub company-news stories for the configured liquid-stock universe, then ranks up to 15 news-covered candidates using keyword headline tone (50%), provider-reported daily performance relative to SPY (35%), and related-headline coverage breadth (15%). Scores below 55 are excluded. This is a relative research signal, not a probability or expected return; the current free-plan path does not use historical candles or trading volume. Candidate signals may later expand to material company news, earnings/guidance changes, price/volume behavior, sector performance, and broader market conditions. Only rank candidates covered by the available data.

For every candidate, retain:

- The selection criteria, component signals, and ranking score or rank.
- News and market-data sources with timestamps.
- Supporting and contrary evidence.
- The generated rationale and any validation outcome.

The first implementation uses deterministic scoring and templated explanations; it does not use an LLM to invent or determine facts. Avoid opaque claims such as “best stock” or unsupported numerical ratings.

## 7. Data, email, and technical components

The current local implementation uses Finnhub for market/news inputs, Resend for email, Express for the API, and SQLite for local persistence. The system also needs:

- A responsive web frontend for the dashboard, methodology, and email preferences.
- A backend API and persistent store for subscribers, preferences, runs, candidate evidence, briefings, and delivery records.
- A scheduled worker for retrieval, screening, generation, validation, and email delivery.
- Licensed U.S. market-data and news APIs whose terms permit the intended display and email use.
- An email provider with verified sending domain, unsubscribe support, bounce handling, and delivery logs.
- Secrets management, access controls, rate limits, and operational monitoring.

Provider credentials and a verified Resend sender are configured locally through `.env`; no secrets are committed. The scheduled worker runs weekdays at 8:00 a.m. Eastern by default. The starter universe is configurable and intentionally limited; Finnhub coverage is not all news or all listed stocks.

Do not assume scraped or delayed market data can be redistributed. Confirm provider licensing, attribution, retention, and display requirements before implementation.

## 8. Reliability, safety, and privacy requirements

- Clearly label data timestamps, delays, and missing coverage.
- Do not send a success-shaped briefing if required data or validation fails.
- Make scheduled runs and email retries idempotent to prevent duplicate messages.
- Store the evidence behind every generated claim for review and debugging.
- Protect subscriber emails and preferences; collect only what is needed and provide deletion/unsubscribe handling.
- Use restrained, non-personalized language and disclose that the briefing is informational.
- Review applicable financial-promotion, email, privacy, and market-data licensing requirements before public launch.

## 9. Implementation milestones

### Milestone 1 — Product and provider decisions

- Confirm weekday delivery time and time zone.
- Choose the initial eligible-stock universe; cap each briefing at 10 ideas and allow fewer when evidence is weak.
- Verify Finnhub and Resend plan limits, freshness, sender setup, and redistribution rights before launch.
- Define the eligible universe, licensed news/market coverage, ranking signals, exclusions, and how “why it ranked” will be evaluated. Set 10 as the maximum number of ideas, not a quota.

### Milestone 2 — Dashboard prototype

- Build the dashboard and stock-idea layout using representative, clearly labeled sample data.
- Add the methodology, evidence, and risk sections.
- Review readability and ensure facts are visually distinguished from generated interpretation.

### Milestone 3 — Data and screening pipeline

- Integrate selected providers.
- Implement ingestion, validation, candidate screening, and stored evidence.
- Test stale data, provider outages, missing news, and empty candidate sets.

### Milestone 4 — Evidence-grounded generation

- Generate concise explanations from stored evidence.
- Add claim/source validation and explicit failure handling.
- Review sample briefings for factual support, balanced risks, and clarity.

### Milestone 5 — Scheduling and email

- Add weekday scheduling in Eastern Time, subscription preferences, and email verification.
- Persist briefings before delivery; add retries, duplicate prevention, unsubscribe, and delivery tracking.
- Test time-zone transitions and failed/repeated runs.

### Milestone 6 — Pilot and launch readiness

- Run an internal pilot and manually review briefings for a defined period.
- Measure data freshness, source coverage, briefing delivery success, duplicate sends, and unsupported-claim rate.
- Complete licensing, privacy, security, and compliance review before opening subscriptions.

## 10. MVP acceptance criteria

- A weekday scheduled run produces a briefing with a visible generation time and source timestamps.
- The briefing contains no more than 10 ranked ideas; every featured stock includes a specific, traceable explanation for its rank and a balanced risk note.
- Every factual claim in the briefing can be traced to retrieved evidence.
- Stale or failed inputs are disclosed; the system does not fabricate picks or data.
- Each active subscriber receives at most one email per scheduled run, with a working unsubscribe path.
- The dashboard presents the latest successful briefing even if an email attempt fails.

## 11. Decisions to confirm before implementation

- Delivery time: proposed default is 8:00 a.m. Eastern Time, Monday through Friday.
- Eligible universe: for example, major U.S. exchanges only, with minimum price/liquidity requirements.
- News and market coverage: select licensed feeds, define their coverage/freshness limits, and disclose those limits; do not claim to analyze all available news.
- Whether users can choose interest/risk filters in the MVP, or whether the briefing is the same for everyone.
- Preferred email provider and initial deployment environment, once the project stack is established.
