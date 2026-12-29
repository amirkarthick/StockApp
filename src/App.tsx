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
import {
  NEGATIVE_TERMS,
  POSITIVE_TERMS,
  SCORE_THRESHOLD,
  SCORING_FACTORS,
  SCORING_WEIGHTS,
} from "../server/methodology.js";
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
import { downloadCsv } from "./exportCsv";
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
type HistoryView = "daily" | "monthly";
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

type MonthlyTickerSummary = {
  ticker: string;
  sector: string;
  daysFeatured: number;
  avgScore: number;
  peakScore: number;
  bestRank: number;
  firstDate: string;
  firstPrice: number;
  latestDate: string;
  latestPrice: number;
  priceChangePercent: number;
};

type MonthlyDaySummary = {
  date: string;
  generatedAt: string;
  dataAsOf: string;
  pickCount: number;
  spyChange: number | null;
  topTickers: string[];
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
    case "bookmark-filled":
      return (
        <svg {...common} fill="currentColor">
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
    case "search":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
    case "chevron-down":
      return (
        <svg {...common}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      );
    case "chevron-up":
      return (
        <svg {...common}>
          <path d="m6 15 6-6 6 6" />
        </svg>
      );
    case "close":
      return (
        <svg {...common}>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      );
    case "download":
      return (
        <svg {...common}>
          <path d="M12 3v12m0 0-4-4m4 4 4-4" />
          <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        </svg>
      );
    case "sun":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      );
    case "moon":
      return (
        <svg {...common}>
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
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

/**
 * Minimalist inline SVG price-move sparkline.
 * Plots real closing prices when available; otherwise renders the 1D move curve.
 */
function MoveSparkline({
  changePercent,
  points,
  width = 72,
  height = 24,
}: {
  changePercent: number;
  points?: number[];
  width?: number;
  height?: number;
}) {
  const hasRealPoints = Array.isArray(points) && points.length >= 2;
  const isPositive = hasRealPoints
    ? (points[points.length - 1] ?? 0) >= (points[0] ?? 0)
    : changePercent >= 0;
  const stroke = isPositive ? "#2f765d" : "#a85240";
  const fill = isPositive ? "rgba(47,118,93,0.12)" : "rgba(168,82,64,0.12)";

  if (hasRealPoints) {
    const minVal = Math.min(...points);
    const maxVal = Math.max(...points);
    const span = Math.max(0.0001, maxVal - minVal);
    const padX = 2;
    const padY = 3;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const coords = points.map((value, idx) => {
      const x = padX + (idx / (points.length - 1)) * innerW;
      const y = padY + innerH - ((value - minVal) / span) * innerH;
      return [x, y] as const;
    });
    const lineD = coords
      .map(([x, y], idx) => `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(" ");
    const firstX = coords[0]?.[0] ?? padX;
    const last = coords[coords.length - 1] ?? [width - padX, height / 2];
    const areaD = `${lineD} L ${last[0].toFixed(1)} ${height - 1} L ${firstX.toFixed(1)} ${height - 1} Z`;

    return (
      <svg
        aria-label={`${points.length}-day price trend`}
        className="move-sparkline"
        height={height}
        role="img"
        viewBox={`0 0 ${width} ${height}`}
        width={width}
      >
        <path d={areaD} fill={fill} />
        <path
          d={lineD}
          fill="none"
          stroke={stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.65"
        />
        <circle cx={last[0]} cy={last[1]} fill={stroke} r="2.2" />
      </svg>
    );
  }

  const clamped = Math.max(-10, Math.min(10, changePercent));
  const midY = height / 2;
  const deltaY = (clamped / 10) * (height * 0.38);
  const startY = Math.max(3, Math.min(height - 3, midY + deltaY * 0.45));
  const endY = Math.max(3, Math.min(height - 3, midY - deltaY));
  const cp1Y = startY + (midY - startY) * 0.6;
  const cp2Y = midY + (endY - midY) * 0.35;
  const pathD = `M 2 ${startY.toFixed(1)} C ${(width * 0.32).toFixed(1)} ${cp1Y.toFixed(1)}, ${(width * 0.62).toFixed(1)} ${cp2Y.toFixed(1)}, ${(width - 4).toFixed(1)} ${endY.toFixed(1)}`;
  const areaD = `${pathD} L ${(width - 4).toFixed(1)} ${height - 1} L 2 ${height - 1} Z`;

  return (
    <svg
      aria-label={`Daily move ${formatPercent(changePercent)}`}
      className="move-sparkline"
      height={height}
      role="img"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
    >
      <line
        stroke="#e3e8e3"
        strokeDasharray="2 2"
        strokeWidth="1"
        x1="2"
        x2={width - 4}
        y1={startY}
        y2={startY}
      />
      <path d={areaD} fill={fill} />
      <path
        d={pathD}
        fill="none"
        stroke={stroke}
        strokeLinecap="round"
        strokeWidth="1.75"
      />
      <circle cx={width - 4} cy={endY} fill={stroke} r="2.2" />
    </svg>
  );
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
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [apiStatus, setApiStatus] = useState<ApiStatus | null>(null);
  const [apiError, setApiError] = useState("");
  const [tickerInput, setTickerInput] = useState("");
  const [watchlist, setWatchlist] = useState<string[]>(() =>
    loadStoredWatchlist(),
  );
  const [watchlistNotice, setWatchlistNotice] = useState("");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [compareTickers, setCompareTickers] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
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
        };
        if (active) {
          setBriefing(result.briefing);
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
            <div className="avatar">MB</div>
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
            dateLabel={dateLabel}
            email={email}
            notice={notice}
            noticeIsError={noticeIsError}
            onEmailChange={setEmail}
            onNavigate={navigate}
            onOpenTicker={openTickerDrawer}
            onSubscribe={handleSubscribe}
            onToggleCompare={toggleCompare}
            onToggleWatchlist={toggleWatchlist}
            picks={normalizedPicks}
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
          <div className="section-kicker">THE DAILY NOTE</div>
          <h2>Today&apos;s top {picks.length || 10} research ideas</h2>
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
                      {filteredPicks.map((pick) => (
                        <StockPickCard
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
                        />
                      ))}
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
              Evidence-backed stock-research briefings, delivered{" "}
              {scheduleLabel.charAt(0).toLowerCase()}
              {scheduleLabel.slice(1)}.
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
                {scheduleLabel} · Double opt-in confirmation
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
                We publish the exact weights, keyword lists, sources, and risks
                behind every score.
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

function StockPickCard({
  pick,
  expanded,
  isWatched: _isWatched,
  isCompared,
  onToggleExpand,
  onToggleWatchlist: _onToggleWatchlist,
  onToggleCompare,
  onOpenDetail,
}: {
  pick: StockPick;
  expanded: boolean;
  isWatched: boolean;
  isCompared: boolean;
  onToggleExpand: () => void;
  onToggleWatchlist: () => void;
  onToggleCompare: () => void;
  onOpenDetail: () => void;
}) {
  const companyName = getCompanyName(pick.ticker);
  const sector = pick.sector ?? getCompanySector(pick.ticker);

  return (
    <article
      className={`stock-pick-card ${pick.relativeChangePercent >= 0 ? "pick-outperform" : "pick-underperform"}`}
      id={`pick-${pick.ticker}`}
    >
      <div className="stock-pick-header">
        <div className="stock-rank">#{pick.rank}</div>
        <div className="stock-identity">
          <div className="stock-identity-heading">
            <h3>
              <button
                className="ticker-title-btn"
                onClick={onOpenDetail}
                type="button"
              >
                {pick.ticker}
              </button>
            </h3>
            {companyName && <span className="company-name">{companyName}</span>}
            <span className="sector-tag">{sector}</span>
          </div>
          <span>Quote {formatEtDateTime(pick.priceAsOf)}</span>
        </div>
        <div className="stock-header-right">
          <MoveSparkline
            changePercent={pick.changePercent}
            points={pick.sparkline}
          />
          <div className="stock-price">
            <strong>{formatPrice(pick.price)}</strong>
            <span
              className={
                pick.changePercent >= 0 ? "value-up" : "value-down"
              }
            >
              {formatPercent(pick.changePercent)} · {formatSpread(pick.relativeChangePercent)} vs SPY
            </span>
          </div>
        </div>
      </div>

      <div className="stock-score">
        <div>
          <span>Research signal</span>
          <strong>{pick.score}/100</strong>
        </div>
        <div aria-label={pick.scoreLabel} className="score-track" role="img">
          <span style={{ width: `${pick.score}%` }} />
        </div>
        <div className="stock-score-actions">
          <button
            className={`card-inline-action ${isCompared ? "active-compare" : ""}`}
            onClick={onToggleCompare}
            type="button"
          >
            {isCompared ? "Comparing ✓" : "+ Compare"}
          </button>
          <button
            className="card-inline-action"
            onClick={onOpenDetail}
            type="button"
          >
            Research
          </button>
          <button
            aria-expanded={expanded}
            className="card-expand-btn"
            onClick={onToggleExpand}
            type="button"
          >
            {expanded ? "Hide details" : "Show details"}
            <Icon name={expanded ? "chevron-up" : "chevron-down"} size={14} />
          </button>
        </div>
      </div>

      {expanded && (
        <>
          <div className="stock-detail-grid">
            <div>
              <h4>Why it ranked</h4>
              <ul>
                {pick.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>
            <div className="risk-list">
              <h4>Risks to review</h4>
              <ul>
                {pick.risks.map((risk) => (
                  <li key={risk}>{risk}</li>
                ))}
              </ul>
            </div>
          </div>

          {pick.articles.length > 0 && (
            <div className="stock-sources">
              <h4>Recent news ({pick.articles.length})</h4>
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
                        {article.headline} <Icon name="external" size={13} />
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
          )}
        </>
      )}
    </article>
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
                  label="Headline tone"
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

function formatMonthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  if (!year || !m) return month;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, m - 1, 15)));
}

function formatShortIsoDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  if (!year || !month || !day) return dateStr;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function DailySignalChart({
  picks,
  spyChange,
  onOpenTicker,
}: {
  picks: StockPick[];
  spyChange: number | undefined;
  onOpenTicker: (symbol: string) => void;
}) {
  if (picks.length === 0) return null;

  const width = 640;
  const height = 220;
  const pad = { top: 20, right: 28, bottom: 34, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const moves = picks.map((p) => p.changePercent);
  const spy = spyChange ?? 0;
  const minMove = Math.min(-1, spy - 0.5, ...moves) - 0.4;
  const maxMove = Math.max(1, spy + 0.5, ...moves) + 0.4;
  const moveSpan = Math.max(1, maxMove - minMove);

  const scores = picks.map((p) => p.score);
  const minScore = Math.max(0, Math.min(50, ...scores) - 5);
  const maxScore = Math.min(100, Math.max(80, ...scores) + 5);
  const scoreSpan = Math.max(10, maxScore - minScore);

  const xOf = (val: number) => pad.left + ((val - minMove) / moveSpan) * plotW;
  const yOf = (val: number) =>
    pad.top + plotH - ((val - minScore) / scoreSpan) * plotH;

  const spyX = xOf(spy);
  const yTicks = [
    Math.round(minScore),
    Math.round((minScore + maxScore) / 2),
    Math.round(maxScore),
  ];
  const xTicks = [minMove, 0, maxMove].map((v) => Math.round(v * 10) / 10);

  return (
    <div className="history-chart-card">
      <div className="history-chart-head">
        <div>
          <h3>Signal score vs. daily move</h3>
          <span>Click any point to inspect the ticker breakdown</span>
        </div>
        <div className="chart-legend">
          <span>
            <i className="legend-dot legend-up" /> Beats SPY
          </span>
          <span>
            <i className="legend-dot legend-down" /> Trails SPY
          </span>
        </div>
      </div>
      <div className="svg-chart-wrap">
        <svg
          aria-label="Scatter chart of signal score versus daily move"
          className="history-svg-chart"
          role="img"
          viewBox={`0 0 ${width} ${height}`}
        >
          {yTicks.map((tick) => (
            <g key={`y-${tick}`}>
              <line
                stroke="#eef1ed"
                strokeWidth="1"
                x1={pad.left}
                x2={width - pad.right}
                y1={yOf(tick)}
                y2={yOf(tick)}
              />
              <text
                fill="#8a958d"
                fontSize="10"
                textAnchor="end"
                x={pad.left - 7}
                y={yOf(tick) + 3.5}
              >
                {tick}
              </text>
            </g>
          ))}

          <line
            stroke="#c5cec7"
            strokeDasharray="4 3"
            strokeWidth="1.2"
            x1={spyX}
            x2={spyX}
            y1={pad.top}
            y2={height - pad.bottom}
          />
          <text
            fill="#66766c"
            fontSize="9.5"
            fontWeight="700"
            textAnchor="middle"
            x={spyX}
            y={pad.top - 6}
          >
            SPY {formatPercent(spy)}
          </text>

          {xTicks.map((tick, idx) => (
            <text
              fill="#8a958d"
              fontSize="10"
              key={`x-${idx}`}
              textAnchor="middle"
              x={xOf(tick)}
              y={height - pad.bottom + 16}
            >
              {formatPercent(tick)}
            </text>
          ))}
          <text
            fill="#7a887f"
            fontSize="10"
            textAnchor="middle"
            x={pad.left + plotW / 2}
            y={height - 4}
          >
            Daily move (%)
          </text>

          {picks.map((pick) => {
            const cx = xOf(pick.changePercent);
            const cy = yOf(pick.score);
            const beatsSpy = pick.relativeChangePercent >= 0;
            const fill = beatsSpy ? "#2f765d" : "#a85240";
            return (
              <g
                className="chart-point"
                key={pick.ticker}
                onClick={() => onOpenTicker(pick.ticker)}
              >
                <title>
                  {`${pick.ticker}: Score ${pick.score}/100, Move ${formatPercent(pick.changePercent)} (${formatSpread(pick.relativeChangePercent)} vs SPY)`}
                </title>
                <circle
                  cx={cx}
                  cy={cy}
                  fill={fill}
                  fillOpacity="0.88"
                  r="6"
                  stroke="#fff"
                  strokeWidth="1.5"
                />
                <text
                  fill="#26382e"
                  fontSize="9.5"
                  fontWeight="700"
                  textAnchor="middle"
                  x={cx}
                  y={cy - 10}
                >
                  {pick.ticker}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function MonthlyFrequencyChart({
  summary,
  totalDays,
  onOpenTicker,
}: {
  summary: MonthlyTickerSummary[];
  totalDays: number;
  onOpenTicker: (symbol: string) => void;
}) {
  const top = summary.slice(0, 10);
  if (top.length === 0) return null;
  const maxDays = Math.max(1, totalDays, ...top.map((item) => item.daysFeatured));

  return (
    <div className="history-chart-card">
      <div className="history-chart-head">
        <div>
          <h3>Most featured tickers</h3>
          <span>Days in top 10 (out of {totalDays} saved)</span>
        </div>
      </div>
      <div className="hbar-list">
        {top.map((item) => {
          const pct = Math.max(8, Math.round((item.daysFeatured / maxDays) * 100));
          return (
            <button
              className="hbar-row"
              key={item.ticker}
              onClick={() => onOpenTicker(item.ticker)}
              title={`${item.ticker}: ${item.daysFeatured} days, avg score ${item.avgScore}/100`}
              type="button"
            >
              <span className="hbar-ticker">{item.ticker}</span>
              <span className="hbar-track">
                <span
                  className="hbar-fill"
                  style={{ width: `${pct}%` }}
                />
              </span>
              <span className="hbar-val">
                {item.daysFeatured}d · {item.avgScore}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MonthlyCalendarHeatmap({
  month,
  days,
  onSelectDate,
}: {
  month: string;
  days: MonthlyDaySummary[];
  onSelectDate: (date: string) => void;
}) {
  const [year, m] = month.split("-").map(Number);
  if (!year || !m) return null;

  const firstWeekday = new Date(Date.UTC(year, m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const dayMap = new Map(days.map((d) => [d.date, d]));

  const cells: Array<{ day: number | null; date?: string; entry?: MonthlyDaySummary }> = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ day: null });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const date = `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ day: d, date, entry: dayMap.get(date) });
  }

  return (
    <div className="history-chart-card">
      <div className="history-chart-head">
        <div>
          <h3>Briefing calendar</h3>
          <span>{days.length} saved trading day{days.length === 1 ? "" : "s"} in {formatMonthLabel(month)}</span>
        </div>
      </div>
      <div className="cal-weekdays" aria-hidden="true">
        {["S", "M", "T", "W", "T", "F", "S"].map((label, idx) => (
          <span key={idx}>{label}</span>
        ))}
      </div>
      <div className="cal-grid">
        {cells.map((cell, idx) => {
          if (cell.day === null) {
            return <span className="cal-cell cal-empty" key={`empty-${idx}`} />;
          }
          if (cell.entry && cell.date) {
            const intensity =
              cell.entry.pickCount >= 8
                ? "cal-high"
                : cell.entry.pickCount >= 4
                  ? "cal-mid"
                  : "cal-low";
            return (
              <button
                className={`cal-cell cal-saved ${intensity}`}
                key={cell.date}
                onClick={() => onSelectDate(cell.date!)}
                title={`${cell.date}: ${cell.entry.pickCount} ideas`}
                type="button"
              >
                {cell.day}
              </button>
            );
          }
          return (
            <span className="cal-cell cal-none" key={cell.date}>
              {cell.day}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function HistoryPage({
  watchlist: _watchlist,
  onToggleWatchlist: _onToggleWatchlist,
  onOpenTicker,
}: {
  watchlist: string[];
  onToggleWatchlist: (symbol: string) => void;
  onOpenTicker: (symbol: string) => void;
}) {
  const [view, setView] = useState<HistoryView>("daily");
  const [dates, setDates] = useState<string[]>([]);
  const [months, setMonths] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [dayBriefing, setDayBriefing] = useState<DailyBriefing | null>(null);
  const [dayRuns, setDayRuns] = useState<
    Array<{
      slot: "morning" | "midday" | "evening";
      generatedAt: string;
      dataAsOf: string;
      briefing: DailyBriefing;
    }>
  >([]);
  const [selectedSlot, setSelectedSlot] = useState<string>("latest");
  const [monthlySummary, setMonthlySummary] = useState<MonthlyTickerSummary[]>(
    [],
  );
  const [monthlyDays, setMonthlyDays] = useState<MonthlyDaySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadDates() {
      setLoading(true);
      try {
        const res = await fetch("/api/briefings/history?dates=1");
        if (!res.ok) throw new Error("Could not load briefing history.");
        const data = (await res.json()) as {
          dates: string[];
          months: string[];
        };
        if (!active) return;
        setDates(data.dates);
        setMonths(data.months);
        if (data.dates[0]) setSelectedDate(data.dates[0]);
        if (data.months[0]) setSelectedMonth(data.months[0]);
        setError("");
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load history.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadDates();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (view !== "daily" || !selectedDate) return;
    let active = true;
    async function loadDay() {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/briefings/history?date=${encodeURIComponent(selectedDate)}`,
        );
        if (!res.ok) throw new Error("Could not load that day's briefing.");
        const data = (await res.json()) as {
          briefing: DailyBriefing | null;
          runs?: Array<{
            slot: "morning" | "midday" | "evening";
            generatedAt: string;
            dataAsOf: string;
            briefing: DailyBriefing;
          }>;
        };
        if (active) {
          setDayBriefing(data.briefing);
          setDayRuns(data.runs ?? []);
          setSelectedSlot("latest");
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load briefing.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadDay();
    return () => {
      active = false;
    };
  }, [view, selectedDate]);

  useEffect(() => {
    if (view !== "monthly" || !selectedMonth) return;
    let active = true;
    async function loadMonth() {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/briefings/history?month=${encodeURIComponent(selectedMonth)}`,
        );
        if (!res.ok) throw new Error("Could not load monthly summary.");
        const data = (await res.json()) as {
          summary: MonthlyTickerSummary[];
          days: MonthlyDaySummary[];
        };
        if (active) {
          setMonthlySummary(data.summary);
          setMonthlyDays(data.days);
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load monthly summary.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadMonth();
    return () => {
      active = false;
    };
  }, [view, selectedMonth]);

  const activeDayBriefing =
    selectedSlot === "latest"
      ? dayBriefing
      : dayRuns.find((run) => run.slot === selectedSlot)?.briefing ??
        dayBriefing;

  const spyChange = activeDayBriefing?.benchmarks.find(
    (item) => item.symbol === "SPY",
  )?.changePercent;
  const normalizedDayPicks = useMemo(() => {
    if (!activeDayBriefing) return [];
    return normalizeBriefingPicks(activeDayBriefing.picks, spyChange);
  }, [activeDayBriefing, spyChange]);

  const topFeatured = monthlySummary[0];
  const avgPicksPerDay =
    monthlyDays.length > 0
      ? (
          monthlyDays.reduce((sum, day) => sum + day.pickCount, 0) /
          monthlyDays.length
        ).toFixed(1)
      : "—";

  return (
    <div className="page-wrap secondary-page">
      <div className="eyebrow">
        <span className="eyebrow-line" />
        ARCHIVE &amp; CONSISTENCY
      </div>
      <section className="welcome-row">
        <div>
          <h1>Briefing history</h1>
          <p className="welcome-subtitle">
            Browse past daily recommendations or review monthly consistency
            across saved runs.
          </p>
        </div>
        <div className="view-toggle" role="group" aria-label="History view">
          <button
            className={view === "daily" ? "active" : ""}
            onClick={() => setView("daily")}
            type="button"
          >
            Daily
          </button>
          <button
            className={view === "monthly" ? "active" : ""}
            onClick={() => setView("monthly")}
            type="button"
          >
            Monthly
          </button>
        </div>
      </section>

      {error && (
        <p className="form-notice error history-error" role="status">
          {error}
        </p>
      )}

      {dates.length === 0 && !loading ? (
        <div className="history-empty">
          <h3>No archived briefings yet.</h3>
          <p>
            Once daily briefings run, each trading day will appear here for
            daily and monthly review.
          </p>
        </div>
      ) : view === "daily" ? (
        <section className="history-section">
          <div className="history-picker-bar">
            <span className="jump-rail-label">Date:</span>
            <div className="history-date-chips">
              {dates.map((date) => (
                <button
                  className={`filter-pill ${selectedDate === date ? "active" : ""}`}
                  key={date}
                  onClick={() => setSelectedDate(date)}
                  type="button"
                >
                  {formatShortIsoDate(date)}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="history-empty">Loading briefing…</div>
          ) : activeDayBriefing ? (
            <>
              {dayRuns.length > 1 && (
                <div className="history-picker-bar">
                  <span className="jump-rail-label">Run:</span>
                  <div className="history-date-chips">
                    {dayRuns.map((run) => (
                      <button
                        className={`filter-pill ${selectedSlot === run.slot ? "active" : ""}`}
                        key={run.slot}
                        onClick={() => setSelectedSlot(run.slot)}
                        type="button"
                      >
                        {run.slot.charAt(0).toUpperCase() + run.slot.slice(1)} (
                        {formatEtDateTime(run.generatedAt)})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="market-strip history-pulse">
                <div className="market-strip-title">
                  <span className="market-icon" aria-hidden="true">
                    ↗
                  </span>
                  <div>
                    <h2 className="market-strip-heading">
                      {formatShortIsoDate(activeDayBriefing.date)}
                    </h2>
                    <span>
                      {normalizedDayPicks.length} ideas · Data as of{" "}
                      {formatEtDateTime(activeDayBriefing.dataAsOf)}
                    </span>
                  </div>
                </div>
                <div className="market-values">
                  {["SPY", "QQQ", "DIA", "IWM"].map((symbol) => {
                    const bm = activeDayBriefing.benchmarks.find(
                      (item) => item.symbol === symbol,
                    );
                    return (
                      <div key={symbol}>
                        <span>{symbol}</span>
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
                <button
                  className="export-csv-btn"
                  onClick={() => {
                    downloadCsv(
                      `marketbrief-history-${activeDayBriefing.date}${selectedSlot !== "latest" ? `-${selectedSlot}` : ""}.csv`,
                      [
                        "Rank",
                        "Ticker",
                        "Company",
                        "Sector",
                        "Price (USD)",
                        "1D Move (%)",
                        "vs SPY (pp)",
                        "Signal Score",
                        "Top Headline",
                      ],
                      normalizedDayPicks.map((pick) => [
                        pick.rank,
                        pick.ticker,
                        getCompanyName(pick.ticker) ?? "",
                        pick.sector ?? getCompanySector(pick.ticker),
                        Number(pick.price.toFixed(2)),
                        Number(pick.changePercent.toFixed(2)),
                        Number(pick.relativeChangePercent.toFixed(2)),
                        pick.score,
                        pick.articles[0]?.headline ?? "",
                      ]),
                    );
                  }}
                  title="Download this day's briefing as CSV"
                  type="button"
                >
                  <Icon name="download" size={14} />
                  Export CSV
                </button>
              </div>

              <DailySignalChart
                onOpenTicker={onOpenTicker}
                picks={normalizedDayPicks}
                spyChange={spyChange}
              />

              <div className="universe-table-wrap">
                <table className="universe-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Ticker</th>
                      <th>Sector</th>
                      <th>Price</th>
                      <th>1D Move</th>
                      <th>vs SPY</th>
                      <th>Score</th>
                      <th>Top headline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {normalizedDayPicks.map((pick) => {
                      const firstArticle = pick.articles[0];
                      return (
                        <tr key={pick.ticker}>
                          <td>
                            <span className="jump-rank">#{pick.rank}</span>
                          </td>
                          <td>
                            <button
                              className="table-ticker-btn"
                              onClick={() => onOpenTicker(pick.ticker)}
                              type="button"
                            >
                              <strong>{pick.ticker}</strong>
                              <span>
                                {getCompanyName(pick.ticker) ?? pick.ticker}
                              </span>
                            </button>
                          </td>
                          <td>
                            <span className="sector-tag">
                              {pick.sector ?? getCompanySector(pick.ticker)}
                            </span>
                          </td>
                          <td>{formatPrice(pick.price)}</td>
                          <td
                            className={
                              pick.changePercent >= 0
                                ? "value-up"
                                : "value-down"
                            }
                          >
                            {formatPercent(pick.changePercent)}
                          </td>
                          <td
                            className={
                              pick.relativeChangePercent >= 0
                                ? "value-up"
                                : "value-down"
                            }
                          >
                            {formatSpread(pick.relativeChangePercent)}
                          </td>
                          <td>
                            <strong>{pick.score}/100</strong>
                          </td>
                          <td className="history-headline-cell">
                            {firstArticle ? firstArticle.headline : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="history-empty">
              No briefing found for {selectedDate}.
            </div>
          )}
        </section>
      ) : (
        <section className="history-section">
          <div className="history-picker-bar">
            <span className="jump-rail-label">Month:</span>
            <div className="history-date-chips">
              {months.map((month) => (
                <button
                  className={`filter-pill ${selectedMonth === month ? "active" : ""}`}
                  key={month}
                  onClick={() => setSelectedMonth(month)}
                  type="button"
                >
                  {formatMonthLabel(month)}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="history-empty">Loading monthly summary…</div>
          ) : (
            <>
              <div className="history-kpi-grid">
                <div className="history-kpi-card">
                  <span>Saved trading days</span>
                  <strong>{monthlyDays.length}</strong>
                </div>
                <div className="history-kpi-card">
                  <span>Unique tickers featured</span>
                  <strong>{monthlySummary.length}</strong>
                </div>
                <div className="history-kpi-card">
                  <span>Most featured</span>
                  <strong>
                    {topFeatured
                      ? `${topFeatured.ticker} (${topFeatured.daysFeatured}d)`
                      : "—"}
                  </strong>
                </div>
                <div className="history-kpi-card">
                  <span>Avg picks / day</span>
                  <strong>{avgPicksPerDay}</strong>
                </div>
              </div>

              <div className="history-charts-grid">
                <MonthlyFrequencyChart
                  onOpenTicker={onOpenTicker}
                  summary={monthlySummary}
                  totalDays={monthlyDays.length}
                />
                <MonthlyCalendarHeatmap
                  days={monthlyDays}
                  month={selectedMonth}
                  onSelectDate={(date) => {
                    setSelectedDate(date);
                    setView("daily");
                  }}
                />
              </div>

              <div className="method-table-card history-card">
                <div className="method-table-head">
                  <div>
                    <div className="section-kicker">
                      {formatMonthLabel(selectedMonth).toUpperCase()}
                    </div>
                    <h2>Most featured stocks</h2>
                  </div>
                  <div className="history-head-right">
                    <span className="demo-badge">
                      <span />
                      INFORMATIONAL ONLY
                    </span>
                    <button
                      className="export-csv-btn"
                      onClick={() => {
                        downloadCsv(
                          `marketbrief-monthly-${selectedMonth}.csv`,
                          [
                            "Ticker",
                            "Company",
                            "Sector",
                            "Days Featured",
                            "Total Saved Days",
                            "Avg Score",
                            "Peak Score",
                            "Best Rank",
                            "First Date",
                            "First Price (USD)",
                            "Latest Date",
                            "Latest Price (USD)",
                            "Change Since First (%)",
                          ],
                          monthlySummary.map((item) => [
                            item.ticker,
                            getCompanyName(item.ticker) ?? "",
                            item.sector,
                            item.daysFeatured,
                            monthlyDays.length,
                            item.avgScore,
                            item.peakScore,
                            item.bestRank,
                            item.firstDate,
                            Number(item.firstPrice.toFixed(2)),
                            item.latestDate,
                            Number(item.latestPrice.toFixed(2)),
                            item.daysFeatured > 1
                              ? Number(item.priceChangePercent.toFixed(2))
                              : "",
                          ]),
                        );
                      }}
                      title="Download monthly summary as CSV"
                      type="button"
                    >
                      <Icon name="download" size={14} />
                      Export CSV
                    </button>
                  </div>
                </div>
                <div className="universe-table-wrap history-table-inner">
                  <table className="universe-table">
                    <thead>
                      <tr>
                        <th>Ticker</th>
                        <th>Sector</th>
                        <th>Days featured</th>
                        <th>Avg score</th>
                        <th>Peak score</th>
                        <th>Best rank</th>
                        <th>First → Latest</th>
                        <th>Since first</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthlySummary.map((item) => (
                        <tr key={item.ticker}>
                          <td>
                            <button
                              className="table-ticker-btn"
                              onClick={() => onOpenTicker(item.ticker)}
                              type="button"
                            >
                              <strong>{item.ticker}</strong>
                              <span>
                                {getCompanyName(item.ticker) ?? item.ticker}
                              </span>
                            </button>
                          </td>
                          <td>
                            <span className="sector-tag">{item.sector}</span>
                          </td>
                          <td>
                            <div className="freq-cell">
                              <strong>
                                {item.daysFeatured}/{monthlyDays.length}
                              </strong>
                              <div className="freq-track">
                                <span
                                  style={{
                                    width: `${monthlyDays.length > 0 ? Math.round((item.daysFeatured / monthlyDays.length) * 100) : 0}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </td>
                          <td>{item.avgScore}/100</td>
                          <td>{item.peakScore}/100</td>
                          <td>#{item.bestRank}</td>
                          <td>
                            {item.daysFeatured > 1
                              ? `${formatPrice(item.firstPrice)} → ${formatPrice(item.latestPrice)}`
                              : formatPrice(item.latestPrice)}
                          </td>
                          <td
                            className={
                              item.daysFeatured > 1
                                ? item.priceChangePercent >= 0
                                  ? "value-up"
                                  : "value-down"
                                : ""
                            }
                          >
                            {item.daysFeatured > 1
                              ? formatPercent(item.priceChangePercent)
                              : "1st day"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="method-table-card history-card">
                <div className="section-kicker">SAVED SNAPSHOTS</div>
                <h2 className="history-subhead">Daily archive</h2>
                <div className="history-days-grid">
                  {monthlyDays.map((day) => (
                    <button
                      className="history-day-tile"
                      key={day.date}
                      onClick={() => {
                        setSelectedDate(day.date);
                        setView("daily");
                      }}
                      type="button"
                    >
                      <div className="history-day-top">
                        <strong>{formatShortIsoDate(day.date)}</strong>
                        {day.spyChange !== null && (
                          <span
                            className={
                              day.spyChange >= 0 ? "value-up" : "value-down"
                            }
                          >
                            SPY {formatPercent(day.spyChange)}
                          </span>
                        )}
                      </div>
                      <span className="history-day-meta">
                        {day.pickCount} ideas · Top: {day.topTickers.join(", ")}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      )}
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

function MethodologyPage() {
  const steps = [
    {
      number: "01",
      title: "Start with current evidence",
      body: "Use licensed U.S. market data and broad news feeds. Require a direct ticker or company match, deduplicate across cards by article ID, and display source domains with ET timestamps.",
      tag: "SOURCE",
    },
    {
      number: "02",
      title: "Screen, don't guess",
      body: `Rank up to 10 noteworthy companies using the published rules-based formula below. Only tickers with at least 1 directly matched headline, a valid quote, and a score of ${SCORE_THRESHOLD}/100 or higher qualify.`,
      tag: "SCREEN",
    },
    {
      number: "03",
      title: "Explain both sides",
      body: "Every idea cites matched headlines, rounded relative spread versus SPY, and specific risk triggers such as negative keywords, trailing performance, or thin coverage.",
      tag: "EXPLAIN",
    },
    {
      number: "04",
      title: "Verify before sharing",
      body: "Check that factual statements match retrieved evidence. If data is stale or no stocks clear the threshold, Marketbrief leaves slots empty rather than forcing a list.",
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
            so. Marketbrief uses traceable data, published scoring weights, and
            balanced explanations.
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

      <section className="method-table-card" aria-label="Scoring formula and weights">
        <div className="method-table-head">
          <div>
            <div className="section-kicker">PUBLISHED SCORING MODEL</div>
            <h2>Signal score weights &amp; formula</h2>
          </div>
          <span className="demo-badge">
            <span />
            MIN THRESHOLD: {SCORE_THRESHOLD}/100
          </span>
        </div>
        <p className="formula-banner">
          <code>
            score = round(tone × {SCORING_WEIGHTS.tone} + market ×{" "}
            {SCORING_WEIGHTS.market} + coverage × {SCORING_WEIGHTS.coverage})
          </code>
        </p>
        <div className="weights-table-wrap">
          <table className="weights-table">
            <thead>
              <tr>
                <th>Factor</th>
                <th>Weight</th>
                <th>Range</th>
                <th>Formula &amp; notes</th>
              </tr>
            </thead>
            <tbody>
              {SCORING_FACTORS.map((factor) => (
                <tr key={factor.id}>
                  <td>
                    <strong>{factor.label}</strong>
                  </td>
                  <td>
                    <span className="weight-pill">{factor.weightPercent}%</span>
                  </td>
                  <td>{factor.range}</td>
                  <td>
                    <code className="formula-inline">{factor.formula}</code>
                    <p>{factor.description}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="keyword-lists-grid">
          <div>
            <h3>Positive headline terms ({POSITIVE_TERMS.length})</h3>
            <div className="keyword-cloud">
              {POSITIVE_TERMS.map((term) => (
                <span className="kw-chip kw-pos" key={term}>
                  {term}
                </span>
              ))}
            </div>
          </div>
          <div>
            <h3>Negative / risk terms ({NEGATIVE_TERMS.length})</h3>
            <div className="keyword-cloud">
              {NEGATIVE_TERMS.map((term) => (
                <span className="kw-chip kw-neg" key={term}>
                  {term}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="method-disclosure">
        <div className="disclosure-icon">
          <Icon name="shield" size={19} />
        </div>
        <div>
          <strong>Important to know</strong>
          <p>
            Rankings use a deterministic rules-based screen, not a prediction
            model. Briefings are general research information, not
            individualized financial advice, a buy/sell instruction, or a
            guarantee of performance.
          </p>
        </div>
      </section>
    </div>
  );
}

export default App;
