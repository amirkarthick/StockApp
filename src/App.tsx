import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  getAllSectors,
  getAllUniverseTickers,
  getCompanyName,
  getCompanySector,
} from "../server/company-names.js";
import { SCORING_WEIGHTS } from "../server/methodology.js";
import type {
  DailyBriefing,
  StockPick,
  StockResearchMetrics,
} from "../server/types.js";
import {
  CompareModal,
  DecisionToolsPanel,
  ResearchMetricsPanel,
} from "./ResearchPanels";
import { AdminPage } from "./AdminPage";
import { AskPanel } from "./AskPanel";
import { ChatWidget } from "./ChatWidget";
import { EarningsStrip } from "./EarningsStrip";
import { downloadCsv } from "./exportCsv";
import { HistoryPage } from "./HistoryPage";
import { Icon, MoveSparkline } from "./icons";
import { MethodologyPage } from "./MethodologyPage";
import { SectorStrip } from "./SectorStrip";
import { StockPickCard } from "./StockPickCard";
import {
  extractDomain,
  formatEtDate,
  formatEtDateTime,
  formatPercent,
  formatPrice,
  formatSpread,
  getMarketStatus,
  getTimeOfDayGreeting,
  loadStoredWatchlist,
  normalizeBriefingPicks,
  saveStoredWatchlist,
} from "./format";

type Page = "overview" | "history" | "watchlist" | "methodology" | "admin";
type DirectionFilter = "all" | "gainers" | "decliners" | "watchlist";
type SortOption = "score" | "change" | "relative" | "ticker";
type ViewMode = "picks" | "universe";

type ApiStatus = {
  marketProviderConfigured: boolean;
  emailProviderConfigured: boolean;
  schedule: string;
  universeCount?: number;
  lastGeneratedAt?: string | null;
  dataAsOf?: string | null;
};

type HistoryEntry = {
  date: string;
  dataAsOf: string;
  picks: Array<{
    ticker: string;
    rank: number;
    score: number;
    price: number;
    changePercent: number;
  }>;
};

const DEFAULT_SCHEDULE = "Weekdays at 8:00 AM, 1:00 PM, and 6:00 PM ET";

function pageFromPathname(pathname: string): Page {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === "/history") return "history";
  if (normalized === "/methodology") return "methodology";
  if (normalized === "/watchlist") return "watchlist";
  if (normalized === "/admin") return "admin";
  return "overview";
}

function pathForPage(page: Page): string {
  if (page === "history") return "/history";
  if (page === "methodology") return "/methodology";
  if (page === "watchlist") return "/watchlist";
  if (page === "admin") return "/admin";
  return "/";
}

function tickerFromSearch(search: string): string | null {
  const params = new URLSearchParams(search);
  const value = params.get("ticker")?.trim().toUpperCase();
  if (!value || !/^[A-Z.]{1,10}$/.test(value)) return null;
  return value;
}

const navItems: { id: Page; label: string; path: string; icon: ReactNode }[] = [
  {
    id: "overview",
    label: "Daily briefing",
    path: "/",
    icon: <Icon name="grid" />,
  },
  {
    id: "history",
    label: "History",
    path: "/history",
    icon: <Icon name="clock" />,
  },
  {
    id: "methodology",
    label: "Methodology",
    path: "/methodology",
    icon: <Icon name="compass" />,
  },
];

function compareFromSearch(search: string): string[] {
  const params = new URLSearchParams(search);
  const raw = params.get("compare");
  if (!raw) return [];
  return [
    ...new Set(
      raw
        .split(",")
        .map((v) => v.trim().toUpperCase())
        .filter((v) => /^[A-Z.]{1,10}$/.test(v)),
    ),
  ].slice(0, 3);
}

function App() {
  const [page, setPage] = useState<Page>(() =>
    pageFromPathname(window.location.pathname),
  );
  const [selectedTicker, setSelectedTicker] = useState<string | null>(() =>
    tickerFromSearch(window.location.search),
  );
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  const [briefing, setBriefing] = useState<DailyBriefing | null>(null);
  const [previousPicks, setPreviousPicks] = useState<
    Array<{ ticker: string; rank: number; score: number }>
  >([]);
  const [comparisonLabel, setComparisonLabel] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [apiStatus, setApiStatus] = useState<ApiStatus | null>(null);
  const [apiError, setApiError] = useState("");
  const [tickerInput, setTickerInput] = useState("");
  const [watchlist, setWatchlist] = useState<string[]>(() =>
    loadStoredWatchlist(),
  );
  const [watchlistNotice, setWatchlistNotice] = useState("");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [compareTickers, setCompareTickers] = useState<string[]>(() =>
    compareFromSearch(window.location.search),
  );
  const [compareOpen, setCompareOpen] = useState(
    () => compareFromSearch(window.location.search).length > 0,
  );
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const attr = document.documentElement.getAttribute("data-theme");
    return attr === "dark" ? "dark" : "light";
  });
  const profileRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem("marketbrief.theme", theme);
    } catch {
      // Ignore storage errors
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", theme === "dark" ? "#0f1512" : "#f6f7f5");
    }
  }, [theme]);

  // Sync URL navigation (Back/Forward)
  useEffect(() => {
    function handlePopState() {
      setPage(pageFromPathname(window.location.pathname));
      setSelectedTicker(tickerFromSearch(window.location.search));
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Close profile menu on outside click or Escape
  useEffect(() => {
    if (!profileMenuOpen) return;
    function handleClick(event: MouseEvent) {
      if (
        profileRef.current &&
        !profileRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setProfileMenuOpen(false);
    }
    window.addEventListener("mousedown", handleClick);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handleClick);
      window.removeEventListener("keydown", handleKey);
    };
  }, [profileMenuOpen]);

  // Persist watchlist to localStorage
  useEffect(() => {
    saveStoredWatchlist(watchlist);
  }, [watchlist]);

  // Load briefing, status, and history
  useEffect(() => {
    let active = true;
    async function refreshBriefing() {
      try {
        const response = await fetch("/api/briefings/latest");
        if (!response.ok) throw new Error("Could not load the latest briefing.");
        const result = (await response.json()) as {
          briefing: DailyBriefing | null;
          previousPicks?: Array<{ ticker: string; rank: number; score: number }>;
          comparisonLabel?: string | null;
        };
        if (active) {
          setBriefing(result.briefing);
          setPreviousPicks(result.previousPicks ?? []);
          setComparisonLabel(result.comparisonLabel ?? null);
          setApiError("");
        }
      } catch (error) {
        if (active) {
          setApiError(
            error instanceof Error
              ? error.message
              : "Briefing service unavailable.",
          );
        }
      }
    }

    async function loadStatus() {
      try {
        const response = await fetch("/api/status");
        if (!response.ok) throw new Error("Could not load status.");
        const result = (await response.json()) as ApiStatus;
        if (active) setApiStatus(result);
      } catch {
        if (active) setApiStatus(null);
      }
    }

    async function loadHistory() {
      try {
        const response = await fetch("/api/briefings/history?limit=14");
        if (!response.ok) return;
        const result = (await response.json()) as { history?: HistoryEntry[] };
        if (active && Array.isArray(result.history)) setHistory(result.history);
      } catch {
        // Optional enhancement; ignore network errors
      }
    }

    void refreshBriefing();
    void loadStatus();
    void loadHistory();
    const interval = window.setInterval(() => {
      void refreshBriefing();
      void loadStatus();
    }, 60_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  function navigate(nextPage: Page) {
    const nextPath = pathForPage(nextPage);
    if (window.location.pathname !== nextPath || window.location.search) {
      window.history.pushState({}, "", nextPath);
    }
    setPage(nextPage);
    setSelectedTicker(null);
    setNotice("");
    setProfileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openTickerDrawer(symbol: string) {
    const normalized = symbol.trim().toUpperCase();
    const url = new URL(window.location.href);
    url.searchParams.set("ticker", normalized);
    window.history.pushState({}, "", `${url.pathname}${url.search}`);
    setSelectedTicker(normalized);
  }

  function closeTickerDrawer() {
    const url = new URL(window.location.href);
    url.searchParams.delete("ticker");
    window.history.pushState(
      {},
      "",
      `${url.pathname}${url.search ? url.search : ""}`,
    );
    setSelectedTicker(null);
  }

  function toggleWatchlist(symbol: string) {
    const normalized = symbol.trim().toUpperCase();
    setWatchlist((current) =>
      current.includes(normalized)
        ? current.filter((item) => item !== normalized)
        : [...current, normalized],
    );
  }

  function toggleCompare(symbol: string) {
    const normalized = symbol.trim().toUpperCase();
    setCompareTickers((current) => {
      if (current.includes(normalized)) {
        return current.filter((item) => item !== normalized);
      }
      if (current.length >= 3) {
        return [...current.slice(1), normalized];
      }
      return [...current, normalized];
    });
  }

  const spyChange = briefing?.benchmarks.find(
    (item) => item.symbol === "SPY",
  )?.changePercent;

  const normalizedPicks = useMemo(() => {
    if (!briefing) return [];
    return normalizeBriefingPicks(briefing.picks, spyChange);
  }, [briefing, spyChange]);

  const dateLabel = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());

  const marketStatus = getMarketStatus();
  const lastUpdatedLabel = briefing?.dataAsOf
    ? formatEtDateTime(briefing.dataAsOf)
    : apiStatus?.dataAsOf
      ? formatEtDateTime(apiStatus.dataAsOf)
      : null;

  const statusText = apiError
    ? "Briefing service unavailable"
    : lastUpdatedLabel
      ? `${marketStatus.label} · Updated ${lastUpdatedLabel}`
      : marketStatus.label;

  const scheduleLabel = apiStatus?.schedule || DEFAULT_SCHEDULE;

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
      setNotice(
        result.message ?? "Check your inbox to confirm your subscription.",
      );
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
    const normalizedTicker = tickerInput.trim().toUpperCase();
    if (!normalizedTicker) return;
    if (!/^[A-Z.]{1,10}$/.test(normalizedTicker)) {
      setWatchlistNotice("Enter a ticker using letters and periods only.");
      return;
    }
    if (watchlist.includes(normalizedTicker)) {
      setWatchlistNotice(`${normalizedTicker} is already on your watchlist.`);
      return;
    }
    setWatchlist((current) => [...current, normalizedTicker]);
    setTickerInput("");
    setWatchlistNotice(`${normalizedTicker} saved to your local watchlist.`);
  }

  const drawerPick = selectedTicker
    ? normalizedPicks.find((item) => item.ticker === selectedTicker) ?? null
    : null;
  const drawerCandidate = selectedTicker
    ? briefing?.candidates?.find((item) => item.ticker === selectedTicker) ??
      null
    : null;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="/"
          onClick={(event) => {
            event.preventDefault();
            navigate("overview");
          }}
        >
          <span className="brand-mark">
            <span />
            <span />
            <span />
          </span>
          <span>marketbrief</span>
        </a>

        <div className="workspace-label">BRIEFING</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navItems.map((item) => (
            <a
              aria-current={page === item.id ? "page" : undefined}
              aria-label={item.label}
              className={`nav-item ${page === item.id ? "active" : ""}`}
              href={item.path}
              key={item.id}
              onClick={(event) => {
                event.preventDefault();
                navigate(item.id);
              }}
              title={item.label}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.id === "watchlist" && watchlist.length > 0 && (
                <span className="nav-count">{watchlist.length}</span>
              )}
              {item.id === "overview" && page === "overview" && (
                <span className="nav-dot" />
              )}
            </a>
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
          <div className="profile profile-static">
            <div className="avatar" aria-hidden="true">
              <svg
                fill="none"
                height="16"
                viewBox="0 0 24 24"
                width="16"
                xmlns="http://www.w3.org/2000/svg"
              >
                <rect
                  fill="currentColor"
                  fillOpacity="0.52"
                  height="8"
                  rx="1.5"
                  width="3.6"
                  x="4"
                  y="12"
                />
                <rect
                  fill="currentColor"
                  fillOpacity="0.76"
                  height="12"
                  rx="1.5"
                  width="3.6"
                  x="10.2"
                  y="8"
                />
                <rect
                  fill="currentColor"
                  height="16"
                  rx="1.5"
                  width="3.6"
                  x="16.4"
                  y="4"
                />
              </svg>
            </div>
            <div className="profile-copy">
              <strong>Marketbrief</strong>
              <span>U.S. Equities · Top 10</span>
            </div>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Marketbrief</span>
            <span className="breadcrumb-divider">/</span>
            <strong>
              {page === "overview"
                ? "Daily briefing"
                : page === "history"
                  ? "History"
                  : page === "watchlist"
                    ? "My watchlist"
                    : page === "admin"
                      ? "Admin"
                      : "Methodology"}
            </strong>
          </div>
          <div className="topbar-right">
            <span className="connection-state">
              <span
                className={`status-dot ${marketStatus.isOpen ? "open" : "closed"}`}
              />
              {statusText}
            </span>
            <button
              aria-label={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              className="theme-toggle-btn"
              onClick={() =>
                setTheme((current) => (current === "dark" ? "light" : "dark"))
              }
              title={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              type="button"
            >
              <Icon name={theme === "dark" ? "sun" : "moon"} size={16} />
            </button>
            <div className="profile-menu-wrap" ref={profileRef}>
              <button
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                aria-label="Workspace menu"
                className="topbar-avatar"
                onClick={() => setProfileMenuOpen((open) => !open)}
                title="Workspace menu"
                type="button"
              >
                MB
              </button>
              {profileMenuOpen && (
                <div className="profile-popover" role="menu">
                  <div className="popover-head">
                    <strong>Marketbrief</strong>
                    <span>U.S. Equities · Top 10</span>
                  </div>
                  <button
                    onClick={() => navigate("overview")}
                    role="menuitem"
                    type="button"
                  >
                    <Icon name="grid" size={15} /> Daily briefing
                  </button>
                  <button
                    onClick={() => navigate("history")}
                    role="menuitem"
                    type="button"
                  >
                    <Icon name="clock" size={15} /> History
                  </button>
                  <button
                    onClick={() => navigate("methodology")}
                    role="menuitem"
                    type="button"
                  >
                    <Icon name="compass" size={15} /> Methodology
                  </button>
                  <button
                    onClick={() => navigate("admin")}
                    role="menuitem"
                    type="button"
                  >
                    <Icon name="shield" size={15} /> Admin
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {page === "overview" && (
          <Overview
            apiError={apiError}
            apiStatus={apiStatus}
            briefing={briefing}
            compareTickers={compareTickers}
            comparisonLabel={comparisonLabel}
            dateLabel={dateLabel}
            email={email}
            history={history}
            notice={notice}
            noticeIsError={noticeIsError}
            onEmailChange={setEmail}
            onNavigate={navigate}
            onOpenTicker={openTickerDrawer}
            onSubscribe={handleSubscribe}
            onToggleCompare={toggleCompare}
            onToggleWatchlist={toggleWatchlist}
            picks={normalizedPicks}
            previousPicks={previousPicks}
            scheduleLabel={scheduleLabel}
            subscriptionLoading={subscriptionLoading}
            watchlist={watchlist}
          />
        )}
        {page === "history" && (
          <HistoryPage
            onOpenTicker={openTickerDrawer}
            onToggleWatchlist={toggleWatchlist}
            watchlist={watchlist}
          />
        )}
        {page === "watchlist" && (
          <WatchlistPage
            briefing={briefing}
            notice={watchlistNotice}
            onAddTicker={handleAddTicker}
            onOpenTicker={openTickerDrawer}
            onRemoveTicker={(value) => {
              setWatchlist((current) =>
                current.filter((item) => item !== value),
              );
              setWatchlistNotice(`${value} removed from your watchlist.`);
            }}
            onTickerChange={setTickerInput}
            picks={normalizedPicks}
            ticker={tickerInput}
            watchlist={watchlist}
          />
        )}
        {page === "methodology" && <MethodologyPage />}
        {page === "admin" && <AdminPage />}
      </main>

      {compareTickers.length > 0 && !compareOpen && (
        <div className="compare-bar" role="region" aria-label="Compare selected stocks">
          <div className="compare-bar-chips">
            {compareTickers.map((symbol) => (
              <span className="compare-bar-chip" key={symbol}>
                {symbol}
                <button
                  aria-label={`Remove ${symbol} from comparison`}
                  onClick={() => toggleCompare(symbol)}
                  type="button"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="compare-bar-actions">
            <button
              className="compare-clear-btn"
              onClick={() => setCompareTickers([])}
              type="button"
            >
              Clear
            </button>
            <button
              className="compare-go-btn"
              onClick={() => setCompareOpen(true)}
              type="button"
            >
              Compare ({compareTickers.length})
            </button>
          </div>
        </div>
      )}

      {compareOpen && compareTickers.length > 0 && (
        <CompareModal
          onClose={() => setCompareOpen(false)}
          onOpenTicker={openTickerDrawer}
          onRemove={(symbol) => {
            setCompareTickers((current) => {
              const next = current.filter((item) => item !== symbol);
              if (next.length === 0) setCompareOpen(false);
              return next;
            });
          }}
          picks={normalizedPicks}
          tickers={compareTickers}
        />
      )}

      {selectedTicker && (
        <TickerDetailDrawer
          candidate={drawerCandidate}
          history={history}
          isWatched={watchlist.includes(selectedTicker)}
          onClose={closeTickerDrawer}
          onToggleWatchlist={() => toggleWatchlist(selectedTicker)}
          pick={drawerPick}
          spyChange={spyChange}
          ticker={selectedTicker}
        />
      )}

      <ChatWidget
        activeTicker={selectedTicker}
        topTickers={normalizedPicks.slice(0, 3).map((pick) => pick.ticker)}
      />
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
  picks,
  previousPicks,
  comparisonLabel,
  history,
  apiStatus,
  apiError,
  scheduleLabel,
  watchlist,
  onEmailChange,
  onSubscribe,
  onNavigate,
  onToggleWatchlist,
  onToggleCompare,
  compareTickers,
  onOpenTicker,
}: {
  dateLabel: string;
  email: string;
  notice: string;
  noticeIsError: boolean;
  subscriptionLoading: boolean;
  briefing: DailyBriefing | null;
  picks: StockPick[];
  previousPicks: Array<{ ticker: string; rank: number; score: number }>;
  comparisonLabel: string | null;
  history: HistoryEntry[];
  apiStatus: ApiStatus | null;
  apiError: string;
  scheduleLabel: string;
  watchlist: string[];
  compareTickers: string[];
  onEmailChange: (value: string) => void;
  onSubscribe: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  onNavigate: (page: Page) => void;
  onToggleWatchlist: (symbol: string) => void;
  onToggleCompare: (symbol: string) => void;
  onOpenTicker: (symbol: string) => void;
}) {
  const greeting = getTimeOfDayGreeting();
  const [searchQuery, setSearchQuery] = useState("");
  const [directionFilter, setDirectionFilter] =
    useState<DirectionFilter>("all");
  const [sectorFilter, setSectorFilter] = useState("all");
  const [sortBy, setSortBy] = useState<SortOption>("score");
  const [viewMode, setViewMode] = useState<ViewMode>("picks");
  const [expandedTickers, setExpandedTickers] = useState<Set<string>>(() => {
    return new Set();
  });
  const [initializedExpansion, setInitializedExpansion] = useState(false);

  // Default: top 3 cards expanded, cards #4-#10 collapsed for easy scanning
  useEffect(() => {
    if (!initializedExpansion && picks.length > 0) {
      setExpandedTickers(new Set(picks.slice(0, 3).map((pick) => pick.ticker)));
      setInitializedExpansion(true);
    }
  }, [picks, initializedExpansion]);

  const availableSectors = useMemo(() => {
    const fromPicks = new Set(
      picks.map((pick) => pick.sector ?? getCompanySector(pick.ticker)),
    );
    return getAllSectors().filter(
      (sector) => viewMode === "universe" || fromPicks.has(sector),
    );
  }, [picks, viewMode]);

  const filteredPicks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = picks.filter((pick) => {
      if (directionFilter === "gainers" && pick.changePercent < 0) return false;
      if (directionFilter === "decliners" && pick.changePercent >= 0)
        return false;
      if (
        directionFilter === "watchlist" &&
        !watchlist.includes(pick.ticker)
      ) {
        return false;
      }
      const sector = pick.sector ?? getCompanySector(pick.ticker);
      if (sectorFilter !== "all" && sector !== sectorFilter) return false;
      if (query) {
        const company = (getCompanyName(pick.ticker) ?? "").toLowerCase();
        if (
          !pick.ticker.toLowerCase().includes(query) &&
          !company.includes(query) &&
          !sector.toLowerCase().includes(query)
        ) {
          return false;
        }
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "change") return b.changePercent - a.changePercent;
      if (sortBy === "relative")
        return b.relativeChangePercent - a.relativeChangePercent;
      if (sortBy === "ticker") return a.ticker.localeCompare(b.ticker);
      return b.score - a.score || a.rank - b.rank;
    });
  }, [picks, searchQuery, directionFilter, sectorFilter, sortBy, watchlist]);

  const universeRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const pickMap = new Map(picks.map((p) => [p.ticker, p]));
    const candidateMap = new Map(
      (briefing?.candidates ?? []).map((c) => [c.ticker, c]),
    );
    const allSymbols = [
      ...new Set([
        ...getAllUniverseTickers(),
        ...picks.map((p) => p.ticker),
        ...(briefing?.candidates ?? []).map((c) => c.ticker),
      ]),
    ];

    const rows = allSymbols.map((ticker) => {
      const pick = pickMap.get(ticker);
      const candidate = candidateMap.get(ticker);
      const sector = pick?.sector ?? candidate?.sector ?? getCompanySector(ticker);
      return {
        ticker,
        name: getCompanyName(ticker) ?? ticker,
        sector,
        price: pick?.price ?? candidate?.price,
        changePercent: pick?.changePercent ?? candidate?.changePercent,
        relativeChangePercent:
          pick?.relativeChangePercent ?? candidate?.relativeChangePercent,
        score: pick?.score ?? candidate?.score,
        status: pick
          ? ("Top 10" as const)
          : candidate?.status === "outside-top-10"
            ? ("Screened" as const)
            : candidate?.status === "below-threshold"
              ? ("Below threshold" as const)
              : ("Unranked" as const),
      };
    });

    return rows
      .filter((row) => {
        if (directionFilter === "gainers" && (row.changePercent ?? -1) < 0)
          return false;
        if (directionFilter === "decliners" && (row.changePercent ?? 1) >= 0)
          return false;
        if (
          directionFilter === "watchlist" &&
          !watchlist.includes(row.ticker)
        ) {
          return false;
        }
        if (sectorFilter !== "all" && row.sector !== sectorFilter) return false;
        if (query) {
          if (
            !row.ticker.toLowerCase().includes(query) &&
            !row.name.toLowerCase().includes(query) &&
            !row.sector.toLowerCase().includes(query)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "ticker") return a.ticker.localeCompare(b.ticker);
        if (sortBy === "change")
          return (b.changePercent ?? -999) - (a.changePercent ?? -999);
        if (sortBy === "relative")
          return (
            (b.relativeChangePercent ?? -999) - (a.relativeChangePercent ?? -999)
          );
        return (b.score ?? -1) - (a.score ?? -1) || a.ticker.localeCompare(b.ticker);
      });
  }, [
    picks,
    briefing,
    searchQuery,
    directionFilter,
    sectorFilter,
    sortBy,
    watchlist,
  ]);

  function toggleCardExpanded(symbol: string) {
    setExpandedTickers((current) => {
      const next = new Set(current);
      if (next.has(symbol)) {
        next.delete(symbol);
      } else {
        next.add(symbol);
      }
      return next;
    });
  }

  function jumpToTicker(symbol: string) {
    setViewMode("picks");
    setExpandedTickers((current) => {
      const next = new Set(current);
      next.add(symbol);
      return next;
    });
    window.requestAnimationFrame(() => {
      const element = document.getElementById(`pick-${symbol}`);
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }

  const allExpanded =
    filteredPicks.length > 0 &&
    filteredPicks.every((pick) => expandedTickers.has(pick.ticker));

  return (
    <div className="page-wrap">
      <div className="eyebrow">
        <span className="eyebrow-line" />
        DAILY U.S. EQUITY INTELLIGENCE
      </div>
      <section className="welcome-row">
        <div>
          <h1>{greeting}</h1>
          <p className="welcome-subtitle">
            AI-powered investment research and intelligence — without the black
            box.
          </p>
          <div className="trust-strip" aria-label="Platform guarantees">
            <span>Timestamped quotes</span>
            <span>·</span>
            <span>Direct source links</span>
            <span>·</span>
            <span>Published formula</span>
            <span>·</span>
            <span>Research only</span>
          </div>
        </div>
        <div className="date-chip">
          <Icon name="clock" size={16} />
          <span>{dateLabel}</span>
        </div>
      </section>

      <section className="feed-banner" aria-label="Briefing summary">
        <div className="feed-banner-icon">
          <Icon name="spark" size={20} />
        </div>
        <div className="feed-banner-copy">
          <strong>
            {briefing
              ? "Your latest evidence-backed briefing"
              : apiError
                ? "Briefing service unavailable"
                : "Your first briefing is waiting for a data run"}
          </strong>
          <span>
            {briefing
              ? `${picks.length} ideas · Generated ${formatEtDateTime(briefing.generatedAt)} · Data as of ${formatEtDateTime(briefing.dataAsOf)}`
              : apiError
                ? apiError
                : "No live prices, news, or stock ideas are shown until the scheduled briefing run completes."}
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

      <section className="market-strip market-strip-top" aria-label="Market pulse">
        <div className="market-strip-title">
          <span className="market-icon" aria-hidden="true">
            ↗
          </span>
          <div>
            <h2 className="market-strip-heading">Market pulse</h2>
            <span>Broad-market context</span>
          </div>
        </div>
        <div className="market-values">
          {["SPY", "QQQ", "DIA", "IWM"].map((symbol) => {
            const bm = briefing?.benchmarks.find(
              (item) => item.symbol === symbol,
            );
            const label =
              symbol === "SPY"
                ? "S&P 500"
                : symbol === "QQQ"
                  ? "Nasdaq 100"
                  : symbol === "DIA"
                    ? "Dow"
                    : "Russell 2000";
            return (
              <div key={symbol}>
                <span>
                  {symbol} · {label}
                </span>
                <strong
                  className={
                    bm
                      ? bm.changePercent >= 0
                        ? "value-up"
                        : "value-down"
                      : ""
                  }
                >
                  {bm ? formatPercent(bm.changePercent) : "—"}
                </strong>
              </div>
            );
          })}
        </div>
        <span className="market-unavailable">
          {briefing
            ? `As of ${formatEtDateTime(briefing.dataAsOf)}`
            : "Awaiting data"}
        </span>
      </section>

      <section className="section-heading">
        <div>
          <div className="section-kicker">DAILY SCREEN</div>
          <h2>Today&apos;s top {picks.length || 10} ranked signals</h2>
        </div>
        <span className="demo-badge">
          <span />
          {briefing
            ? `DATA AS OF ${formatEtDate(briefing.dataAsOf).toUpperCase()}`
            : "AWAITING LIVE DATA"}
        </span>
      </section>

      <section className="ideas-layout">
        <div className="ideas-column">
          {briefing && picks.length > 0 ? (
            <>
              <SectorStrip
                activeSector={sectorFilter}
                onSelectSector={setSectorFilter}
                picks={picks}
              />

              <EarningsStrip onOpenTicker={onOpenTicker} />

              <div className="controls-bar">
                <div className="search-field">
                  <Icon name="search" size={15} />
                  <label className="sr-only" htmlFor="ticker-search">
                    Search or look up any U.S. ticker
                  </label>
                  <input
                    id="ticker-search"
                    onChange={(event) => setSearchQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        const candidate = searchQuery.trim().toUpperCase();
                        if (/^[A-Z.]{1,10}$/.test(candidate)) {
                          onOpenTicker(candidate);
                        }
                      }
                    }}
                    placeholder="Search or look up any ticker (e.g. PLTR)…"
                    type="search"
                    value={searchQuery}
                  />
                  {/^[A-Za-z.]{1,10}$/.test(searchQuery.trim()) && (
                    <button
                      className="lookup-ticker-btn"
                      onClick={() =>
                        onOpenTicker(searchQuery.trim().toUpperCase())
                      }
                      type="button"
                    >
                      Look up {searchQuery.trim().toUpperCase()}
                    </button>
                  )}
                </div>
                <div className="view-toggle" role="group" aria-label="View mode">
                  <button
                    className={viewMode === "picks" ? "active" : ""}
                    onClick={() => setViewMode("picks")}
                    type="button"
                  >
                    Top {picks.length}
                  </button>
                  <button
                    className={viewMode === "universe" ? "active" : ""}
                    onClick={() => setViewMode("universe")}
                    type="button"
                  >
                    Universe ({getAllUniverseTickers().length})
                  </button>
                </div>
                <button
                  className="export-csv-btn"
                  onClick={() => {
                    const dateStamp = briefing?.date ?? new Date().toISOString().slice(0, 10);
                    if (viewMode === "picks") {
                      downloadCsv(
                        `marketbrief-top-picks-${dateStamp}.csv`,
                        [
                          "Rank",
                          "Ticker",
                          "Company",
                          "Sector",
                          "Price (USD)",
                          "1D Move (%)",
                          "vs SPY (pp)",
                          "Signal Score",
                          "News Tone",
                          "Top Headline",
                          "Risks",
                        ],
                        filteredPicks.map((pick) => [
                          pick.rank,
                          pick.ticker,
                          getCompanyName(pick.ticker) ?? "",
                          pick.sector ?? getCompanySector(pick.ticker),
                          Number(pick.price.toFixed(2)),
                          Number(pick.changePercent.toFixed(2)),
                          Number(pick.relativeChangePercent.toFixed(2)),
                          pick.score,
                          pick.newsTone,
                          pick.articles[0]?.headline ?? "",
                          pick.risks.join(" | "),
                        ]),
                      );
                    } else {
                      downloadCsv(
                        `marketbrief-universe-${dateStamp}.csv`,
                        [
                          "Ticker",
                          "Company",
                          "Sector",
                          "Price (USD)",
                          "1D Move (%)",
                          "vs SPY (pp)",
                          "Signal Score",
                          "Status",
                        ],
                        universeRows.map((row) => [
                          row.ticker,
                          row.name,
                          row.sector,
                          row.price !== undefined ? Number(row.price.toFixed(2)) : "",
                          row.changePercent !== undefined
                            ? Number(row.changePercent.toFixed(2))
                            : "",
                          row.relativeChangePercent !== undefined
                            ? Number(row.relativeChangePercent.toFixed(2))
                            : "",
                          row.score ?? "",
                          row.status,
                        ]),
                      );
                    }
                  }}
                  title="Download CSV (Excel & Google Sheets compatible)"
                  type="button"
                >
                  <Icon name="download" size={14} />
                  Export CSV
                </button>
              </div>

              <div className="filter-row">
                <div className="filter-pills" role="group" aria-label="Filter direction">
                  {(
                    [
                      ["all", "All"],
                      ["gainers", "Gainers"],
                      ["decliners", "Decliners"],
                    ] as Array<[DirectionFilter, string]>
                  ).map(([id, label]) => (
                    <button
                      className={`filter-pill ${directionFilter === id ? "active" : ""}`}
                      key={id}
                      onClick={() => setDirectionFilter(id)}
                      type="button"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="filter-selects">
                  <label className="sr-only" htmlFor="sector-select">
                    Filter by sector
                  </label>
                  <select
                    id="sector-select"
                    onChange={(event) => setSectorFilter(event.target.value)}
                    value={sectorFilter}
                  >
                    <option value="all">All sectors</option>
                    {availableSectors.map((sector) => (
                      <option key={sector} value={sector}>
                        {sector}
                      </option>
                    ))}
                  </select>
                  <label className="sr-only" htmlFor="sort-select">
                    Sort results
                  </label>
                  <select
                    id="sort-select"
                    onChange={(event) =>
                      setSortBy(event.target.value as SortOption)
                    }
                    value={sortBy}
                  >
                    <option value="score">Sort: Signal score</option>
                    <option value="change">Sort: Daily move</option>
                    <option value="relative">Sort: Relative vs SPY</option>
                    <option value="ticker">Sort: Ticker (A–Z)</option>
                  </select>
                </div>
              </div>

              {viewMode === "picks" && (
                <>
                  <div className="jump-rail" aria-label="Jump to ticker">
                    <span className="jump-rail-label">Jump:</span>
                    <div className="jump-rail-items">
                      {picks.map((pick) => (
                        <button
                          className="jump-chip"
                          key={pick.ticker}
                          onClick={() => jumpToTicker(pick.ticker)}
                          type="button"
                        >
                          <span className="jump-rank">{pick.rank}</span>
                          <strong>{pick.ticker}</strong>
                          <span
                            className={
                              pick.changePercent >= 0
                                ? "value-up"
                                : "value-down"
                            }
                          >
                            {formatPercent(pick.changePercent)}
                          </span>
                        </button>
                      ))}
                    </div>
                    {filteredPicks.length > 0 && (
                      <button
                        className="expand-all-btn"
                        onClick={() => {
                          if (allExpanded) {
                            setExpandedTickers(
                              new Set(
                                picks.slice(0, 3).map((pick) => pick.ticker),
                              ),
                            );
                          } else {
                            setExpandedTickers(
                              new Set(picks.map((pick) => pick.ticker)),
                            );
                          }
                        }}
                        type="button"
                      >
                        {allExpanded ? "Collapse #4–10" : "Expand all"}
                      </button>
                    )}
                  </div>

                  {filteredPicks.length > 0 ? (
                    <div className="ranked-picks" aria-label="Ranked stock ideas">
                      {filteredPicks.map((pick) => {
                        const prev =
                          previousPicks.length > 0
                            ? previousPicks.find(
                                (item) => item.ticker === pick.ticker,
                              ) ?? null
                            : undefined;
                        const scoreHistory = [...history]
                          .reverse()
                          .slice(-7)
                          .map(
                            (entry) =>
                              entry.picks.find((p) => p.ticker === pick.ticker)
                                ?.score,
                          )
                          .filter((val): val is number => typeof val === "number");
                        return (
                          <StockPickCard
                            comparisonLabel={comparisonLabel}
                            expanded={expandedTickers.has(pick.ticker)}
                            isCompared={compareTickers.includes(pick.ticker)}
                            isWatched={watchlist.includes(pick.ticker)}
                            key={pick.ticker}
                            onOpenDetail={() => onOpenTicker(pick.ticker)}
                            onToggleCompare={() => onToggleCompare(pick.ticker)}
                            onToggleExpand={() => toggleCardExpanded(pick.ticker)}
                            onToggleWatchlist={() =>
                              onToggleWatchlist(pick.ticker)
                            }
                            pick={pick}
                            previousPick={prev}
                            scoreHistory={scoreHistory}
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <div className="empty-filter-state">
                      <p>No picks match your current search or filter.</p>
                      <div className="empty-filter-actions">
                        {/^[A-Za-z.]{1,10}$/.test(searchQuery.trim()) && (
                          <button
                            className="button-primary"
                            onClick={() =>
                              onOpenTicker(searchQuery.trim().toUpperCase())
                            }
                            type="button"
                          >
                            Research {searchQuery.trim().toUpperCase()} live
                          </button>
                        )}
                        <button
                          className="button-secondary"
                          onClick={() => {
                            setSearchQuery("");
                            setDirectionFilter("all");
                            setSectorFilter("all");
                          }}
                          type="button"
                        >
                          Reset filters
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {viewMode === "universe" && (
                <div className="universe-table-wrap">
                  <table className="universe-table">
                    <thead>
                      <tr>
                        <th>Ticker</th>
                        <th>Sector</th>
                        <th>Price</th>
                        <th>1D Move</th>
                        <th>vs SPY</th>
                        <th>Score</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {universeRows.map((row) => {
                        return (
                          <tr key={row.ticker}>
                            <td>
                              <button
                                className="table-ticker-btn"
                                onClick={() => onOpenTicker(row.ticker)}
                                type="button"
                              >
                                <strong>{row.ticker}</strong>
                                <span>{row.name}</span>
                              </button>
                            </td>
                            <td>
                              <span className="sector-tag">{row.sector}</span>
                            </td>
                            <td>
                              {row.price !== undefined
                                ? formatPrice(row.price)
                                : "—"}
                            </td>
                            <td
                              className={
                                row.changePercent !== undefined
                                  ? row.changePercent >= 0
                                    ? "value-up"
                                    : "value-down"
                                  : ""
                              }
                            >
                              {row.changePercent !== undefined
                                ? formatPercent(row.changePercent)
                                : "—"}
                            </td>
                            <td
                              className={
                                row.relativeChangePercent !== undefined
                                  ? row.relativeChangePercent >= 0
                                    ? "value-up"
                                    : "value-down"
                                  : ""
                              }
                            >
                              {row.relativeChangePercent !== undefined
                                ? formatSpread(row.relativeChangePercent)
                                : "—"}
                            </td>
                            <td>
                              {row.score !== undefined ? `${row.score}/100` : "—"}
                            </td>
                            <td>
                              <span
                                className={`status-pill status-${row.status.toLowerCase().replace(/\s+/g, "-")}`}
                              >
                                {row.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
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
                    : "Run the daily screen to see up to 10 ranked U.S. stocks, with the news, market conditions, sources, and risks behind every idea."}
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

          {briefing && (
            <div className="coverage-note">
              <h3>Source coverage</h3>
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

        <aside className="right-column sticky-sidebar">
          <div className="email-card">
            <div className="email-card-head">
              <span className="email-icon">
                <Icon name="mail" size={19} />
              </span>
              <span className="email-state">
                {apiStatus?.emailProviderConfigured
                  ? "EMAIL READY"
                  : "EMAIL PAUSED"}
              </span>
            </div>
            <h3>A calmer inbox starts here.</h3>
            <p>
              One evidence-backed stock-research email, sent each weekday
              morning around 8:00 AM ET.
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
                Email once daily · Web refreshes {scheduleLabel}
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
                We publish the exact weights, AI sentiment process, fallback
                keyword lists, sources, and risks behind every score.
              </p>
              <button
                className="inline-link"
                onClick={() => onNavigate("methodology")}
                type="button"
              >
                View scoring weights <Icon name="arrow" size={14} />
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

function TickerDetailDrawer({
  ticker,
  pick,
  candidate,
  history,
  spyChange,
  isWatched: _isWatched,
  onToggleWatchlist: _onToggleWatchlist,
  onClose,
}: {
  ticker: string;
  pick: StockPick | null;
  candidate: NonNullable<DailyBriefing["candidates"]>[number] | null;
  history: HistoryEntry[];
  spyChange: number | undefined;
  isWatched: boolean;
  onToggleWatchlist: () => void;
  onClose: () => void;
}) {
  const companyName = getCompanyName(ticker);
  const sector = pick?.sector ?? candidate?.sector ?? getCompanySector(ticker);
  const [metrics, setMetrics] = useState<StockResearchMetrics | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [metricsError, setMetricsError] = useState("");
  const price = pick?.price ?? candidate?.price ?? metrics?.price ?? undefined;
  const changePercent =
    pick?.changePercent ??
    candidate?.changePercent ??
    metrics?.changePercent ??
    undefined;
  const relative =
    pick?.relativeChangePercent ?? candidate?.relativeChangePercent;
  const score = pick?.score ?? candidate?.score;

  useEffect(() => {
    let active = true;
    async function loadMetrics() {
      setMetricsLoading(true);
      setMetricsError("");
      try {
        const res = await fetch(
          `/api/stocks/metrics?symbol=${encodeURIComponent(ticker)}`,
        );
        if (!res.ok) throw new Error("Fundamentals currently unavailable.");
        const data = (await res.json()) as { metrics?: StockResearchMetrics };
        if (active) setMetrics(data.metrics ?? null);
      } catch (err) {
        if (active) {
          setMetrics(null);
          setMetricsError(
            err instanceof Error
              ? err.message
              : "Fundamentals currently unavailable.",
          );
        }
      } finally {
        if (active) setMetricsLoading(false);
      }
    }
    void loadMetrics();
    return () => {
      active = false;
    };
  }, [ticker]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const tickerHistory = useMemo(() => {
    return [...history]
      .reverse()
      .map((entry) => {
        const match = entry.picks.find((p) => p.ticker === ticker);
        return match
          ? {
              date: entry.date,
              score: match.score,
              rank: match.rank,
              price: match.price,
              changePercent: match.changePercent,
            }
          : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [history, ticker]);

  return (
    <div
      className="drawer-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <aside
        aria-label={`${ticker} research detail`}
        className="detail-drawer"
        role="dialog"
      >
        <div className="drawer-header">
          <div>
            <div className="drawer-kicker">{sector.toUpperCase()}</div>
            <div className="drawer-title-row">
              <h2>{ticker}</h2>
              {pick && <span className="stock-rank">#{pick.rank}</span>}
            </div>
            {companyName && <p className="drawer-company">{companyName}</p>}
          </div>
          <div className="drawer-header-actions">
            <button
              aria-label="Close detail drawer"
              className="drawer-close-btn"
              onClick={onClose}
              type="button"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          {price !== undefined && changePercent !== undefined && (
            <div className="drawer-price-card">
              <div>
                <strong className="drawer-price">{formatPrice(price)}</strong>
                <div className="drawer-move-row">
                  <span
                    className={
                      changePercent >= 0 ? "value-up" : "value-down"
                    }
                  >
                    {formatPercent(changePercent)} today
                  </span>
                  {relative !== undefined && (
                    <span className="drawer-spread">
                      {formatSpread(relative)} vs SPY
                      {spyChange !== undefined
                        ? ` (${formatPercent(spyChange)})`
                        : ""}
                    </span>
                  )}
                </div>
                {pick && (
                  <span className="drawer-timestamp">
                    Quote updated {formatEtDateTime(pick.priceAsOf)}
                  </span>
                )}
              </div>
              <MoveSparkline
                changePercent={changePercent}
                height={36}
                points={
                  metrics?.sparkline && metrics.sparkline.length >= 2
                    ? metrics.sparkline
                    : pick?.sparkline
                }
                width={108}
              />
            </div>
          )}

          <ResearchMetricsPanel
            currentPrice={price}
            error={metricsError}
            loading={metricsLoading}
            metrics={metrics}
          />

          <AskPanel ticker={ticker} />

          <DecisionToolsPanel
            currentPrice={price}
            metrics={metrics}
            pick={pick}
            ticker={ticker}
          />

          {pick?.scoreBreakdown && (
            <section className="drawer-section">
              <div className="drawer-section-head">
                <h3>Score breakdown</h3>
                <strong>{score}/100</strong>
              </div>
              <div className="breakdown-list">
                <BreakdownRow
                  label={
                    pick.scoreBreakdown.toneMethod === "gemini"
                      ? "Headline tone (AI context)"
                      : "Headline tone (keywords)"
                  }
                  score={pick.scoreBreakdown.toneScore}
                  weight={Math.round(SCORING_WEIGHTS.tone * 100)}
                />
                <BreakdownRow
                  label="Relative move vs SPY"
                  score={pick.scoreBreakdown.marketScore}
                  weight={Math.round(SCORING_WEIGHTS.market * 100)}
                />
                <BreakdownRow
                  label="Headline coverage"
                  score={pick.scoreBreakdown.coverageScore}
                  weight={Math.round(SCORING_WEIGHTS.coverage * 100)}
                />
              </div>
              {(pick.scoreBreakdown.positiveMatches.length > 0 ||
                pick.scoreBreakdown.negativeMatches.length > 0) && (
                <div className="keyword-matches">
                  {pick.scoreBreakdown.positiveMatches.map((term) => (
                    <span className="kw-chip kw-pos" key={`p-${term}`}>
                      +{term}
                    </span>
                  ))}
                  {pick.scoreBreakdown.negativeMatches.map((term) => (
                    <span className="kw-chip kw-neg" key={`n-${term}`}>
                      −{term}
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="drawer-section">
            <h3>Historical signal trend</h3>
            {tickerHistory.length > 0 ? (
              <div className="history-trend">
                <div className="history-bars">
                  {tickerHistory.map((item) => (
                    <div className="history-bar-col" key={item.date}>
                      <span className="history-bar-score">{item.score}</span>
                      <div className="history-bar-track">
                        <span style={{ height: `${item.score}%` }} />
                      </div>
                      <span className="history-bar-date">
                        {item.date.slice(5)}
                      </span>
                    </div>
                  ))}
                </div>
                {tickerHistory.length === 1 && (
                  <p className="drawer-muted">
                    Showing today&apos;s snapshot. Additional bars will appear as
                    daily briefings accumulate.
                  </p>
                )}
              </div>
            ) : (
              <p className="drawer-muted">
                No recent shortlist history recorded for {ticker}.
              </p>
            )}
          </section>

          {pick ? (
            <>
              <section className="drawer-section">
                <h3>Why it ranked</h3>
                <ul className="drawer-list">
                  {pick.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </section>
              <section className="drawer-section">
                <h3>Risks to review</h3>
                <ul className="drawer-list drawer-risk-list">
                  {pick.risks.map((risk) => (
                    <li key={risk}>{risk}</li>
                  ))}
                </ul>
              </section>
              {pick.articles.length > 0 && (
                <section className="drawer-section">
                  <h3>Matched news ({pick.articles.length})</h3>
                  <div className="stock-sources drawer-sources">
                    {pick.articles.map((article) => {
                      let link: string | null = null;
                      try {
                        const url = new URL(article.url);
                        if (url.protocol === "https:") link = url.toString();
                      } catch {
                        link = null;
                      }
                      const domain = extractDomain(article.url);
                      return (
                        <div
                          className="source-row"
                          key={`${article.url}-${article.headline}`}
                        >
                          {link ? (
                            <a href={link} rel="noreferrer" target="_blank">
                              {article.headline}{" "}
                              <Icon name="external" size={13} />
                            </a>
                          ) : (
                            <span>{article.headline}</span>
                          )}
                          <span>
                            {article.source}
                            {domain ? ` (${domain})` : ""} ·{" "}
                            {formatEtDateTime(article.publishedAt)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          ) : (
            <section className="drawer-section">
              <p className="drawer-muted">
                {ticker} is tracked in the Marketbrief universe, but did not
                place in today&apos;s top 10 shortlist.
              </p>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}

function BreakdownRow({
  label,
  score,
  weight,
}: {
  label: string;
  score: number;
  weight: number;
}) {
  return (
    <div className="breakdown-row">
      <div className="breakdown-meta">
        <span>
          {label} <em>({weight}%)</em>
        </span>
        <strong>{score}/100</strong>
      </div>
      <div className="score-track">
        <span style={{ width: `${Math.max(0, Math.min(100, score))}%` }} />
      </div>
    </div>
  );
}

function WatchlistPage({
  ticker,
  watchlist,
  picks,
  briefing,
  notice,
  onTickerChange,
  onAddTicker,
  onRemoveTicker,
  onOpenTicker,
}: {
  ticker: string;
  watchlist: string[];
  picks: StockPick[];
  briefing: DailyBriefing | null;
  notice: string;
  onTickerChange: (value: string) => void;
  onAddTicker: (event: FormEvent<HTMLFormElement>) => void;
  onRemoveTicker: (value: string) => void;
  onOpenTicker: (symbol: string) => void;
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
            Keep the companies you care about in one place, saved in this
            browser.
          </p>
        </div>
      </section>
      <section className="watchlist-panel">
        <div className="panel-heading">
          <div>
            <div className="section-kicker">YOUR COMPANIES</div>
            <h2>Saved tickers ({watchlist.length})</h2>
          </div>
          <span className="demo-badge">
            <span />
            LOCAL STORAGE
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
              Bookmark any stock on the Daily briefing or add a U.S. ticker
              above to track it across visits.
            </p>
          </div>
        ) : (
          <div className="ticker-list">
            {watchlist.map((symbol) => {
              const pick = picks.find((item) => item.ticker === symbol);
              const candidate = briefing?.candidates?.find(
                (item) => item.ticker === symbol,
              );
              const name = getCompanyName(symbol);
              const price = pick?.price ?? candidate?.price;
              const change = pick?.changePercent ?? candidate?.changePercent;
              const score = pick?.score ?? candidate?.score;
              return (
                <div className="ticker-row" key={symbol}>
                  <div className="ticker-monogram">{symbol.slice(0, 1)}</div>
                  <button
                    className="ticker-info ticker-info-btn"
                    onClick={() => onOpenTicker(symbol)}
                    type="button"
                  >
                    <strong>{symbol}</strong>
                    <span>
                      {name ?? "Tracked ticker"}
                      {score !== undefined ? ` · Signal ${score}/100` : ""}
                    </span>
                  </button>
                  <div className="ticker-price-block">
                    <span className="ticker-price">
                      {price !== undefined ? formatPrice(price) : "—"}
                    </span>
                    {change !== undefined && (
                      <span
                        className={`ticker-change ${change >= 0 ? "value-up" : "value-down"}`}
                      >
                        {formatPercent(change)}
                      </span>
                    )}
                  </div>
                  <button
                    className="remove-ticker"
                    onClick={() => onRemoveTicker(symbol)}
                    type="button"
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <div className="watchlist-foot">
          <Icon name="shield" size={15} />
          <span>
            Saved in your browser&apos;s localStorage. Prices reflect the latest
            published briefing.
          </span>
        </div>
      </section>
    </div>
  );
}

export default App;
