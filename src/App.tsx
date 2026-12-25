import {
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { getCompanyName } from "../server/company-names.js";
import type { DailyBriefing, StockPick } from "../server/types.js";

type Page = "overview" | "watchlist" | "methodology";
type ApiStatus = {
  marketProviderConfigured: boolean;
  emailProviderConfigured: boolean;
  schedule: string;
};

function formatPercent(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

function formatPrice(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}

function getTimeOfDayGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning.";
  if (hour >= 12 && hour < 18) return "Good afternoon.";
  return "Good evening.";
}

const navItems: { id: Page; label: string; icon: ReactNode }[] = [
  {
    id: "overview",
    label: "Daily briefing",
    icon: <Icon name="grid" />,
  },
  {
    id: "methodology",
    label: "Methodology",
    icon: <Icon name="compass" />,
  },
];

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (name) {
    case "grid":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="5" rx="2" />
          <rect x="13" y="10" width="8" height="11" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
        </svg>
      );
    case "bookmark":
      return (
        <svg {...common}>
          <path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-4-6 4V4.75Z" />
        </svg>
      );
    case "compass":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m15.7 8.3-2.1 5.3-5.3 2.1 2.1-5.3 5.3-2.1Z" />
        </svg>
      );
    case "arrow":
      return (
        <svg {...common}>
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      );
    case "mail":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m4 7 8 6 8-6" />
        </svg>
      );
    case "clock":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case "spark":
      return (
        <svg {...common}>
          <path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" />
          <path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="m5 12 4 4L19 6" />
        </svg>
      );
    case "external":
      return (
        <svg {...common}>
          <path d="M14 4h6v6M20 4l-9 9" />
          <path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
        </svg>
      );
    default:
      return null;
  }
}

function App() {
  const [page, setPage] = useState<Page>("overview");
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [briefing, setBriefing] = useState<DailyBriefing | null>(null);
  const [apiStatus, setApiStatus] = useState<ApiStatus | null>(null);
  const [apiError, setApiError] = useState("");
  const [ticker, setTicker] = useState("");
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [watchlistNotice, setWatchlistNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function refreshBriefing() {
      try {
        const response = await fetch("/api/briefings/latest");
        if (!response.ok) throw new Error("Could not load the latest briefing.");
        const result = (await response.json()) as {
          briefing: DailyBriefing | null;
        };
        if (active) {
          setBriefing(result.briefing);
          setApiError("");
        }
      } catch (error) {
        if (active) {
          setApiError(
            error instanceof Error ? error.message : "Briefing service unavailable.",
          );
        }
      }
    }

    async function loadStatus() {
      try {
        const response = await fetch("/api/status");
        if (!response.ok) throw new Error("Could not load provider status.");
        const result = (await response.json()) as ApiStatus;
        if (active) setApiStatus(result);
      } catch {
        if (active) setApiStatus(null);
      }
    }

    void refreshBriefing();
    void loadStatus();
    const interval = window.setInterval(() => {
      void refreshBriefing();
      void loadStatus();
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const dateLabel = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());

  async function handleSubscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim()) return;
    setSubscriptionLoading(true);
    setNotice("");
    setNoticeIsError(false);
    try {
      const response = await fetch("/api/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = (await response.json()) as {
        message?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(result.error ?? "Subscription failed.");
      setNotice(result.message ?? "Check your inbox to confirm your subscription.");
    } catch (error) {
      setNoticeIsError(true);
      setNotice(
        error instanceof Error ? error.message : "Could not submit your email.",
      );
    } finally {
      setSubscriptionLoading(false);
    }
  }

  function handleAddTicker(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedTicker = ticker.trim().toUpperCase();
    if (!normalizedTicker) return;
    if (!/^[A-Z.]{1,10}$/.test(normalizedTicker)) {
      setWatchlistNotice("Enter a ticker using letters and periods only.");
      return;
    }
    if (watchlist.includes(normalizedTicker)) {
      setWatchlistNotice(`${normalizedTicker} is already on your list.`);
      return;
    }
    setWatchlist((current) => [...current, normalizedTicker]);
    setTicker("");
    setWatchlistNotice(
      "Added to this prototype's temporary watchlist. Live lookup is not connected.",
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" onClick={() => setPage("overview")}>
          <span className="brand-mark">
            <span />
            <span />
            <span />
          </span>
          <span>marketbrief</span>
        </a>

        <div className="workspace-label">WORKSPACE</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navItems.map((item) => (
            <button
              aria-label={item.label}
              className={`nav-item ${page === item.id ? "active" : ""}`}
              key={item.id}
              onClick={() => {
                setPage(item.id);
                setNotice("");
              }}
              type="button"
              title={item.label}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.id === "overview" && <span className="nav-dot" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span className="note-icon">
              <Icon name="shield" size={16} />
            </span>
            <p>
              Research, not
              <br />
              investment advice.
            </p>
          </div>
          <div className="profile">
            <div className="avatar">MB</div>
            <div>
              <strong>Your workspace</strong>
              <span>Free preview</span>
            </div>
            <span className="profile-menu" aria-hidden="true">
              ···
            </span>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>
              {page === "overview"
                ? "Daily briefing"
                : page === "watchlist"
                  ? "My watchlist"
                  : "Methodology"}
            </strong>
          </div>
          <div className="topbar-right">
            <span className="connection-state">
              <span
                className={`status-dot ${apiStatus?.marketProviderConfigured ? "connected" : ""}`}
              />
              {apiStatus?.marketProviderConfigured
                ? "Finnhub key set"
                : apiStatus
                  ? "Data feed not connected"
                  : "Backend unavailable"}
            </span>
            <button
              className="topbar-avatar"
              type="button"
              aria-label="Workspace profile"
              title="Workspace profile"
            >
              MB
            </button>
          </div>
        </header>

        {page === "overview" && (
          <Overview
            dateLabel={dateLabel}
            email={email}
            notice={notice}
            noticeIsError={noticeIsError}
            subscriptionLoading={subscriptionLoading}
            briefing={briefing}
            apiStatus={apiStatus}
            apiError={apiError}
            onEmailChange={setEmail}
            onSubscribe={handleSubscribe}
            onNavigate={setPage}
          />
        )}
        {page === "watchlist" && (
          <WatchlistPage
            ticker={ticker}
            watchlist={watchlist}
            notice={watchlistNotice}
            onTickerChange={setTicker}
            onAddTicker={handleAddTicker}
            onRemoveTicker={(value) => {
              setWatchlist((current) => current.filter((item) => item !== value));
              setWatchlistNotice(`${value} removed from your temporary list.`);
            }}
          />
        )}
        {page === "methodology" && <MethodologyPage />}
      </main>
    </div>
  );
}

function Overview({
  dateLabel,
  email,
  notice,
  noticeIsError,
  subscriptionLoading,
  briefing,
  apiStatus,
  apiError,
  onEmailChange,
  onSubscribe,
  onNavigate,
}: {
  dateLabel: string;
  email: string;
  notice: string;
  noticeIsError: boolean;
  subscriptionLoading: boolean;
  briefing: DailyBriefing | null;
  apiStatus: ApiStatus | null;
  apiError: string;
  onEmailChange: (value: string) => void;
  onSubscribe: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  onNavigate: (page: Page) => void;
}) {
  const greeting = getTimeOfDayGreeting();

  return (
    <div className="page-wrap">
      <div className="eyebrow">
        <span className="eyebrow-line" />
        YOUR MARKET, MADE CLEAR
      </div>
      <section className="welcome-row">
        <div>
          <h1>{greeting}</h1>
          <p className="welcome-subtitle">
            A thoughtful start to your investing research.
          </p>
        </div>
        <div className="date-chip">
          <Icon name="clock" size={16} />
          <span>{dateLabel}</span>
        </div>
      </section>

      <section className="feed-banner" aria-label="Data connection status">
        <div className="feed-banner-icon">
          <Icon name="spark" size={20} />
        </div>
        <div className="feed-banner-copy">
          <strong>
            {briefing
              ? "Your latest evidence-backed briefing"
              : apiError
                ? "Briefing service unavailable"
                : apiStatus?.marketProviderConfigured
                  ? "Finnhub key set; waiting for a successful run"
                  : "Your first briefing is waiting for a data connection"}
          </strong>
          <span>
            {briefing
              ? `${briefing.picks.length} ideas · Generated ${new Date(briefing.generatedAt).toLocaleString()} · Data as of ${briefing.dataAsOf}`
              : apiError
                ? apiError
                : "No live prices, news, or stock ideas are shown until the backend is configured and a run succeeds."}
          </span>
        </div>
        <button
          className="text-action"
          type="button"
          onClick={() => onNavigate("methodology")}
        >
          How it works <Icon name="arrow" size={16} />
        </button>
      </section>

      <section className="section-heading">
        <div>
          <div className="section-kicker">THE DAILY NOTE</div>
          <h2>Today&apos;s top 10 research ideas</h2>
        </div>
        <span className="demo-badge">
          <span />
          {briefing ? `DATA AS OF ${briefing.dataAsOf}` : "AWAITING LIVE DATA"}
        </span>
      </section>

      <section className="ideas-layout">
        <div className="ideas-column">
          {briefing && briefing.picks.length > 0 ? (
            <div className="ranked-picks" aria-label="Ranked stock ideas">
              {briefing.picks.map((pick) => (
                <StockPickCard key={pick.ticker} pick={pick} />
              ))}
            </div>
          ) : (
            <div className="empty-ideas">
              <div className="empty-illustration">
                <div className="illustration-orbit orbit-one" />
                <div className="illustration-orbit orbit-two" />
                <div className="illustration-paper">
                  <div className="paper-mark">
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="paper-line line-long" />
                  <div className="paper-line line-short" />
                  <div className="paper-chart">
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
                <span className="orbit-star star-one">✦</span>
                <span className="orbit-star star-two">✳</span>
              </div>
              <div className="empty-copy">
                <span className="empty-label">
                  {briefing ? "NO QUALIFYING IDEAS" : "BRIEFING NOT GENERATED"}
                </span>
                <h3>Evidence first. Ideas second.</h3>
                <p>
                  {briefing
                    ? "No stocks in the configured universe met the evidence threshold today. The system did not force a top-10 list."
                    : "Connect the providers and run the daily screen to see up to 10 ranked U.S. stocks, with the news, market conditions, sources, and risks behind every idea."}
                </p>
                <button
                  className="button-secondary"
                  onClick={() => onNavigate("methodology")}
                  type="button"
                >
                  Explore our approach <Icon name="arrow" size={16} />
                </button>
              </div>
            </div>
          )}
          <div className="market-strip">
            <div className="market-strip-title">
              <span className="market-icon">↗</span>
              <div>
                <strong>Market pulse</strong>
                <span>Broad-market context</span>
              </div>
            </div>
            <div className="market-values">
              <div>
                <span>SPY · S&amp;P 500</span>
                <strong>{benchmarkValue(briefing, "SPY")}</strong>
              </div>
              <div>
                <span>QQQ · Nasdaq 100</span>
                <strong>{benchmarkValue(briefing, "QQQ")}</strong>
              </div>
              <div>
                <span>DIA · Dow</span>
                <strong>{benchmarkValue(briefing, "DIA")}</strong>
              </div>
            </div>
            <span className="market-unavailable">
              {briefing ? "Latest daily move" : "Connect data to view"}
            </span>
          </div>
          {briefing && (
            <div className="coverage-note">
              <strong>Source coverage</strong>
              {briefing.warnings.length > 0 && (
                <ul>
                  {briefing.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
              <p>{briefing.sourceCoverage}</p>
            </div>
          )}
        </div>

        <aside className="right-column">
          <div className="email-card">
            <div className="email-card-head">
              <span className="email-icon">
                <Icon name="mail" size={19} />
              </span>
              <span className="email-state">
                {apiStatus?.emailProviderConfigured
                  ? "EMAIL READY"
                  : "EMAIL NOT CONFIGURED"}
              </span>
            </div>
            <h3>A calmer inbox starts here.</h3>
            <p>
              One considered stock-research briefing, delivered each weekday
              morning.
            </p>
            <form className="email-form" onSubmit={onSubscribe}>
              <label className="sr-only" htmlFor="briefing-email">
                Email address
              </label>
              <input
                autoComplete="email"
                id="briefing-email"
                onChange={(event) => onEmailChange(event.target.value)}
                placeholder="you@example.com"
                required
                type="email"
                value={email}
              />
              <button disabled={subscriptionLoading} type="submit">
                {subscriptionLoading ? "Sending…" : "Notify me"}{" "}
                {!subscriptionLoading && <Icon name="arrow" size={16} />}
              </button>
            </form>
            {notice ? (
              <p
                className={`form-notice ${noticeIsError ? "error" : ""}`}
                role="status"
              >
                {notice}
              </p>
            ) : (
              <span className="email-footnote">
                {apiStatus?.schedule
                  ? `${apiStatus.schedule} · Confirm by email`
                  : "Weekdays · 8:00 a.m. ET · Confirm by email"}
              </span>
            )}
            <div className="email-divider" />
            <div className="privacy-note">
              <Icon name="shield" size={15} />
              <span>Your email stays yours. No spam, ever.</span>
            </div>
          </div>
          <div className="principle-card">
            <div className="principle-icon">
              <Icon name="spark" size={17} />
            </div>
            <div>
              <strong>Every idea earns its place.</strong>
              <p>
                We show the reasoning, the sources, and what could go wrong.
              </p>
              <button
                className="inline-link"
                onClick={() => onNavigate("methodology")}
                type="button"
              >
                Our principles <Icon name="arrow" size={14} />
              </button>
            </div>
          </div>
          <div className="disclaimer-card">
            <div className="disclaimer-title">
              <Icon name="shield" size={15} />
              <strong>Thoughtful by design</strong>
            </div>
            <p>
              Marketbrief is a research companion—not financial advice or a
              promise of returns.
            </p>
          </div>
        </aside>
      </section>
      <footer className="page-footer">
        <span>Built for clearer research, not quicker trades.</span>
        <span>U.S. stocks only · Informational use</span>
      </footer>
    </div>
  );
}

function benchmarkValue(
  briefing: DailyBriefing | null,
  symbol: string,
): string {
  const benchmark = briefing?.benchmarks.find((item) => item.symbol === symbol);
  return benchmark ? formatPercent(benchmark.changePercent) : "—";
}

function StockPickCard({ pick }: { pick: StockPick }) {
  const companyName = getCompanyName(pick.ticker);

  return (
    <article className="stock-pick-card">
      <div className="stock-pick-header">
        <div className="stock-rank">#{pick.rank}</div>
        <div className="stock-identity">
          <div className="stock-identity-heading">
            <strong>{pick.ticker}</strong>
            {companyName && <span className="company-name">{companyName}</span>}
          </div>
          <span>
            U.S.-listed stock · Quote {new Date(pick.priceAsOf).toLocaleString()}
          </span>
        </div>
        <div className="stock-price">
          <strong>{formatPrice(pick.price)}</strong>
          <span>{formatPercent(pick.changePercent)} · daily move</span>
        </div>
      </div>
      <div className="stock-score">
        <div>
          <span>Research signal</span>
          <strong>{pick.score}/100</strong>
        </div>
        <div
          aria-label={pick.scoreLabel}
          className="score-track"
          role="img"
        >
          <span style={{ width: `${pick.score}%` }} />
        </div>
        <span className="score-caption">{pick.scoreLabel}</span>
      </div>
      <div className="stock-detail-grid">
        <div>
          <strong>Why it ranked</strong>
          <ul>
            {pick.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
        <div className="risk-list">
          <strong>Risks to review</strong>
          <ul>
            {pick.risks.map((risk) => (
              <li key={risk}>{risk}</li>
            ))}
          </ul>
        </div>
      </div>
      {pick.articles.length > 0 && (
        <div className="stock-sources">
          <strong>Recent news</strong>
          {pick.articles.map((article) => {
            let link: string | null = null;
            try {
              const url = new URL(article.url);
              if (url.protocol === "https:") link = url.toString();
            } catch {
              link = null;
            }
            return (
              <div className="source-row" key={`${article.url}-${article.headline}`}>
                {link ? (
                  <a href={link} rel="noreferrer" target="_blank">
                    {article.headline} <Icon name="external" size={13} />
                  </a>
                ) : (
                  <span>{article.headline}</span>
                )}
                <span>
                  {article.source} ·{" "}
                  {new Date(article.publishedAt).toLocaleDateString()}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

function WatchlistPage({
  ticker,
  watchlist,
  notice,
  onTickerChange,
  onAddTicker,
  onRemoveTicker,
}: {
  ticker: string;
  watchlist: string[];
  notice: string;
  onTickerChange: (value: string) => void;
  onAddTicker: (event: FormEvent<HTMLFormElement>) => void;
  onRemoveTicker: (value: string) => void;
}) {
  return (
    <div className="page-wrap secondary-page">
      <div className="eyebrow">
        <span className="eyebrow-line" />
        KEEP AN EYE ON WHAT MATTERS
      </div>
      <section className="welcome-row">
        <div>
          <h1>My watchlist</h1>
          <p className="welcome-subtitle">
            Keep the companies you care about in one place.
          </p>
        </div>
      </section>
      <section className="watchlist-panel">
        <div className="panel-heading">
          <div>
            <div className="section-kicker">YOUR COMPANIES</div>
            <h2>Watchlist</h2>
          </div>
          <span className="demo-badge">
            <span />
            LOCAL PREVIEW
          </span>
        </div>
        <form className="ticker-form" onSubmit={onAddTicker}>
          <label className="sr-only" htmlFor="ticker-input">
            Add a stock ticker
          </label>
          <input
            id="ticker-input"
            maxLength={10}
            onChange={(event) => onTickerChange(event.target.value)}
            placeholder="Add a ticker (e.g. MSFT)"
            value={ticker}
          />
          <button className="button-primary" type="submit">
            <Icon name="plus" size={16} /> Add ticker
          </button>
        </form>
        {notice && (
          <p className="form-notice watchlist-notice" role="status">
            {notice}
          </p>
        )}
        {watchlist.length === 0 ? (
          <div className="watchlist-empty">
            <div className="watchlist-empty-icon">
              <Icon name="bookmark" size={22} />
            </div>
            <strong>Your watchlist is ready when you are.</strong>
            <p>
              Add a U.S. ticker to preview your list. Company details and quotes
              will appear when a data provider is connected.
            </p>
          </div>
        ) : (
          <div className="ticker-list">
            {watchlist.map((symbol) => (
              <div className="ticker-row" key={symbol}>
                <div className="ticker-monogram">
                  {symbol.slice(0, 1)}
                </div>
                <div className="ticker-info">
                  <strong>{symbol}</strong>
                  <span>Company lookup unavailable</span>
                </div>
                <span className="ticker-price">—</span>
                <button
                  className="remove-ticker"
                  onClick={() => onRemoveTicker(symbol)}
                  type="button"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="watchlist-foot">
          <Icon name="shield" size={15} />
          <span>
            Your list stays in this page session only. No live stock data is
            being fetched.
          </span>
        </div>
      </section>
    </div>
  );
}

function MethodologyPage() {
  const steps = [
    {
      number: "01",
      title: "Start with current evidence",
      body: "Use licensed U.S. market data and broad news feeds. Check timestamps, coverage, and freshness; disclose that no provider covers every source.",
      tag: "SOURCE",
    },
    {
      number: "02",
      title: "Screen, don't guess",
      body: "Rank up to 10 noteworthy companies using a published rules-based score combining related-headline tone, daily performance versus SPY, and headline coverage.",
      tag: "SCREEN",
    },
    {
      number: "03",
      title: "Explain both sides",
      body: "Each idea should show why it ranked, link to supporting sources, and describe relevant risks or contrary signals.",
      tag: "EXPLAIN",
    },
    {
      number: "04",
      title: "Verify before sharing",
      body: "Check that factual statements match retrieved evidence. If data is stale or a claim cannot be supported, leave it out.",
      tag: "VERIFY",
    },
  ];

  return (
    <div className="page-wrap secondary-page">
      <div className="eyebrow">
        <span className="eyebrow-line" />
        THE THINKING BEHIND THE BRIEFING
      </div>
      <section className="welcome-row">
        <div>
          <h1>Clarity over hype.</h1>
          <p className="welcome-subtitle">
            A transparent process for turning market information into research
            prompts.
          </p>
        </div>
      </section>
      <section className="method-hero">
        <div className="method-hero-copy">
          <div className="section-kicker">OUR PROMISE</div>
          <h2>Show the work behind every idea.</h2>
          <p>
            A stock should never appear in a briefing just because an AI says
            so. Marketbrief is designed to use traceable data, clear screening
            criteria, and balanced explanations.
          </p>
        </div>
        <div className="method-hero-stamp">
          <Icon name="shield" size={28} />
          <strong>Evidence-led</strong>
          <span>Not a crystal ball</span>
        </div>
      </section>
      <section className="method-grid">
        {steps.map((step) => (
          <article className="method-card" key={step.number}>
            <div className="method-card-top">
              <span className="method-number">{step.number}</span>
              <span className="method-tag">{step.tag}</span>
            </div>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </article>
        ))}
      </section>
      <section className="method-disclosure">
        <div className="disclosure-icon">
          <Icon name="shield" size={19} />
        </div>
        <div>
          <strong>Important to know</strong>
          <p>
            Current stock ideas and email delivery require provider credentials
            and a verified sender. Rankings use a rules-based screen, not a
            prediction model. Briefings are general research information, not
            individualized financial advice, a buy/sell instruction, or a
            guarantee of performance.
          </p>
        </div>
      </section>
    </div>
  );
}

export default App;
