import {
  articleMatchesTicker,
  getCompanySector,
} from "../server/company-names.js";
import {
  computeRoundedSpread,
  computeSignalScore,
  NEGATIVE_TERMS,
  POSITIVE_TERMS,
  roundOneDecimal,
} from "../server/methodology.js";
import type { ScoreBreakdown, StockPick } from "../server/types.js";

const ET_TZ = "America/New_York";

export function formatPercent(value: number): string {
  const rounded = roundOneDecimal(value);
  return `${rounded >= 0 ? "+" : ""}${rounded.toFixed(1)}%`;
}

export function formatSpread(value: number): string {
  const rounded = roundOneDecimal(value);
  return `${rounded >= 0 ? "+" : ""}${rounded.toFixed(1)} pp`;
}

export function formatPrice(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}

export function formatEtDateTime(value: string | undefined | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: ET_TZ,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
  return `${formatted} ET`;
}

export function formatEtDate(value: string | undefined | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: ET_TZ,
    month: "short",
    day: "numeric",
  }).format(date);
}

function formatYmd(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function observedHoliday(year: number, monthIndex: number, day: number): string {
  const d = new Date(Date.UTC(year, monthIndex, day));
  const dow = d.getUTCDay();
  if (dow === 6) d.setUTCDate(d.getUTCDate() - 1); // Saturday -> Friday
  else if (dow === 0) d.setUTCDate(d.getUTCDate() + 1); // Sunday -> Monday
  return formatYmd(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function nthWeekday(
  year: number,
  monthIndex: number,
  weekday: number,
  n: number,
): string {
  const first = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const offset = (weekday - first + 7) % 7;
  return formatYmd(year, monthIndex, 1 + offset + (n - 1) * 7);
}

function lastWeekday(year: number, monthIndex: number, weekday: number): string {
  const lastDate = new Date(Date.UTC(year, monthIndex + 1, 0));
  const diff = (lastDate.getUTCDay() - weekday + 7) % 7;
  lastDate.setUTCDate(lastDate.getUTCDate() - diff);
  return formatYmd(lastDate.getUTCFullYear(), lastDate.getUTCMonth(), lastDate.getUTCDate());
}

function goodFriday(year: number): string {
  // Anonymous Gregorian algorithm for Easter Sunday, minus 2 days
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = new Date(Date.UTC(year, month, day));
  easter.setUTCDate(easter.getUTCDate() - 2);
  return formatYmd(easter.getUTCFullYear(), easter.getUTCMonth(), easter.getUTCDate());
}

function isUsMarketHoliday(ymd: string, year: number): boolean {
  const holidays = new Set([
    observedHoliday(year, 0, 1), // New Year's Day
    observedHoliday(year + 1, 0, 1), // New Year's Day (if observed Dec 31)
    nthWeekday(year, 0, 1, 3), // MLK Jr. Day
    nthWeekday(year, 1, 1, 3), // Presidents' Day
    goodFriday(year), // Good Friday
    lastWeekday(year, 4, 1), // Memorial Day
    observedHoliday(year, 5, 19), // Juneteenth
    observedHoliday(year, 6, 4), // Independence Day
    nthWeekday(year, 8, 1, 1), // Labor Day
    nthWeekday(year, 10, 4, 4), // Thanksgiving Day
    observedHoliday(year, 11, 25), // Christmas Day
  ]);
  return holidays.has(ymd);
}

export function getMarketStatus(now = new Date()): {
  label: string;
  isOpen: boolean;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ET_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const year = Number(map.year ?? "0");
  const month = map.month ?? "01";
  const day = map.day ?? "01";
  const ymd = `${year}-${month}-${day}`;
  const weekday = map.weekday ?? "";
  const isWeekend = weekday === "Sat" || weekday === "Sun";
  const hour = Number(map.hour ?? "0");
  const minute = Number(map.minute ?? "0");
  const minutesOfDay = hour * 60 + minute;

  if (isWeekend) {
    return { label: "Market closed", isOpen: false };
  }
  if (year > 0 && isUsMarketHoliday(ymd, year)) {
    return { label: "Market closed · Holiday", isOpen: false };
  }
  if (minutesOfDay >= 9 * 60 + 30 && minutesOfDay < 16 * 60) {
    return { label: "Market open", isOpen: true };
  }
  if (minutesOfDay >= 4 * 60 && minutesOfDay < 9 * 60 + 30) {
    return { label: "Pre-market", isOpen: false };
  }
  if (minutesOfDay >= 16 * 60 && minutesOfDay < 20 * 60) {
    return { label: "After hours", isOpen: false };
  }
  return { label: "Market closed", isOpen: false };
}

export function extractDomain(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

export function getArticleKey(article: {
  url: string;
  headline: string;
}): string {
  try {
    const parsed = new URL(article.url);
    const id = parsed.searchParams.get("id");
    if (id) return `id:${id}`;
    return `url:${parsed.hostname.toLowerCase()}${parsed.pathname.toLowerCase()}`;
  } catch {
    return `headline:${article.headline.trim().toLowerCase().replace(/\s+/g, " ")}`;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findTerms(text: string, terms: readonly string[]): string[] {
  const lower = text.toLowerCase();
  return terms.filter((term) =>
    new RegExp(`\\b${escapeRegExp(term)}\\b`, "i").test(lower),
  );
}

function shortenHeadline(headline: string, maxLength = 74): string {
  const trimmed = headline.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
}

const BOILERPLATE_RISK =
  "Recent coverage contains negative or contrary headline terms; review the linked articles.";

/**
 * Normalizes picks on the client so even previously stored briefings get:
 * - Cross-card article deduplication by article ID
 * - Direct ticker/company match filtering
 * - Rounded spread consistency vs SPY
 * - Specific non-boilerplate risk lines
 * - Score breakdown & sector fallbacks
 */
export function normalizeBriefingPicks(
  picks: StockPick[],
  spyChangePercent: number | undefined,
): StockPick[] {
  const seenArticleKeys = new Set<string>();
  const spy = spyChangePercent ?? 0;

  return picks.map((pick) => {
    const directMatches = pick.articles.filter((article) =>
      articleMatchesTicker(pick.ticker, article.headline),
    );
    const candidateArticles =
      directMatches.length > 0 ? directMatches : pick.articles;

    const uniqueArticles = candidateArticles.filter((article) => {
      const key = getArticleKey(article);
      if (seenArticleKeys.has(key)) return false;
      seenArticleKeys.add(key);
      return true;
    });

    const stockRounded = roundOneDecimal(pick.changePercent);
    const spyRounded = roundOneDecimal(spy);
    const relativeChangePercent =
      spyChangePercent !== undefined
        ? computeRoundedSpread(pick.changePercent, spyChangePercent)
        : roundOneDecimal(pick.relativeChangePercent);

    // Derive score breakdown if missing (for older stored briefings)
    let scoreBreakdown: ScoreBreakdown | undefined = pick.scoreBreakdown;
    const positiveMatchesSet = new Set<string>();
    const negativeMatchesSet = new Set<string>();
    let negativeHeadline: string | undefined;
    let posCount = 0;
    let negCount = 0;

    for (const article of uniqueArticles) {
      const pos = findTerms(article.headline, POSITIVE_TERMS);
      const neg = findTerms(article.headline, NEGATIVE_TERMS);
      posCount += pos.length;
      negCount += neg.length;
      pos.forEach((t) => positiveMatchesSet.add(t));
      neg.forEach((t) => negativeMatchesSet.add(t));
      if (neg.length > 0 && !negativeHeadline) {
        negativeHeadline = article.headline;
      }
    }

    if (!scoreBreakdown) {
      const { components } = computeSignalScore({
        pos: posCount,
        neg: negCount,
        stockPct: pick.changePercent,
        spyPct: spy,
        articleCount: uniqueArticles.length,
      });
      scoreBreakdown = {
        toneScore: components.tone,
        marketScore: components.market,
        coverageScore: components.coverage,
        positiveMatches: [...positiveMatchesSet],
        negativeMatches: [...negativeMatchesSet],
        articleCount: uniqueArticles.length,
      };
    }

    // Rewrite reasons so spread always matches rounded displayed values
    const toneLabel =
      scoreBreakdown.toneMethod === "gemini"
        ? "AI context-aware tone"
        : "keyword tone";
    const reasons = [
      `${uniqueArticles.length} unique matched headline${uniqueArticles.length === 1 ? "" : "s"}; ${toneLabel} is ${pick.newsTone}${scoreBreakdown.positiveMatches.length > 0 ? ` (${scoreBreakdown.positiveMatches.slice(0, 3).join(", ")})` : ""}.`,
      `Latest quote shows a ${formatPercent(stockRounded)} daily move versus SPY at ${formatPercent(spyRounded)}.`,
      `Relative daily spread is ${formatSpread(relativeChangePercent)} versus SPY.`,
    ];

    // Replace boilerplate risks with specific triggers
    const hasBoilerplate = pick.risks.some((risk) => risk === BOILERPLATE_RISK);
    let risks = pick.risks.filter((risk) => risk !== BOILERPLATE_RISK);
    if (hasBoilerplate || risks.length === 0) {
      const rebuilt: string[] = [];
      if (scoreBreakdown.negativeMatches.length > 0) {
        const terms = scoreBreakdown.negativeMatches
          .slice(0, 3)
          .map((t) => `"${t}"`)
          .join(", ");
        const snippet = negativeHeadline
          ? ` — e.g., "${shortenHeadline(negativeHeadline)}"`
          : "";
        rebuilt.push(`Contrary headline signal (${terms})${snippet}.`);
      }
      for (const existing of risks) {
        if (!rebuilt.includes(existing)) rebuilt.push(existing);
      }
      if (
        relativeChangePercent < 0 &&
        !rebuilt.some((r) => r.toLowerCase().includes("trailed spy"))
      ) {
        rebuilt.push(
          `Trailed SPY by ${Math.abs(relativeChangePercent).toFixed(1)} pp in the latest session.`,
        );
      }
      if (
        uniqueArticles.length <= 2 &&
        !rebuilt.some((r) => r.toLowerCase().includes("thin coverage"))
      ) {
        rebuilt.push(
          `Thin coverage (${uniqueArticles.length} unique matched headline${uniqueArticles.length === 1 ? "" : "s"}); review additional sources.`,
        );
      }
      if (rebuilt.length === 0) {
        rebuilt.push(
          "Screens headline tone and daily momentum only — does not evaluate valuation, earnings quality, or suitability.",
        );
      }
      risks = rebuilt;
    }

    return {
      ...pick,
      sector: pick.sector ?? getCompanySector(pick.ticker),
      relativeChangePercent,
      scoreBreakdown,
      reasons,
      risks,
      articles: uniqueArticles,
    };
  });
}

export function getTimeOfDayGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning.";
  if (hour >= 12 && hour < 18) return "Good afternoon.";
  return "Good evening.";
}

const WATCHLIST_STORAGE_KEY = "marketbrief.watchlist.v1";

export function loadStoredWatchlist(): string[] {
  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim().toUpperCase())
      .filter((item) => /^[A-Z.]{1,10}$/.test(item));
  } catch {
    return [];
  }
}

export function saveStoredWatchlist(watchlist: string[]): void {
  try {
    window.localStorage.setItem(
      WATCHLIST_STORAGE_KEY,
      JSON.stringify([...new Set(watchlist)]),
    );
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}
