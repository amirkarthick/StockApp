import { config } from "../config.js";
import { getRecentSecFilings } from "./sec.js";
import type {
  AnalystConsensus,
  Benchmark,
  EarningsQuarter,
  MarketNews,
  MarketQuote,
  StockResearchMetrics,
  UpcomingEarnings,
} from "../types.js";

const baseUrl = "https://finnhub.io/api/v1";

interface RawNews {
  datetime?: number;
  headline?: string;
  summary?: string;
  source?: string;
  url?: string;
  related?: string;
}

interface RawQuote {
  c?: number;
  dp?: number;
  pc?: number;
  t?: number;
}

async function request<T>(path: string, attempt = 0): Promise<T> {
  if (!config.finnhubApiKey) {
    throw new Error("Finnhub is not configured. Set FINNHUB_API_KEY in .env.");
  }

  const separator = path.includes("?") ? "&" : "?";
  const response = await fetch(
    `${baseUrl}${path}${separator}token=${encodeURIComponent(config.finnhubApiKey)}`,
    { signal: AbortSignal.timeout(15_000) },
  );
  if (response.status === 429 && attempt < 1) {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    return request<T>(path, attempt + 1);
  }
  if (!response.ok) {
    throw new Error(`Finnhub request failed with HTTP ${response.status}.`);
  }
  return (await response.json()) as T;
}

const COMPANY_NEWS_CACHE_TTL_MS = 20 * 60 * 1000;
const QUOTE_CACHE_TTL_MS = 2 * 60 * 1000;
const companyNewsCache = new Map<
  string,
  { expiresAt: number; data: MarketNews[] }
>();
const quoteCache = new Map<string, { expiresAt: number; data: MarketQuote }>();

export async function getMarketNews(): Promise<MarketNews[]> {
  const raw = await request<RawNews[]>("/news?category=general");
  if (!Array.isArray(raw)) {
    throw new Error("Finnhub returned an invalid market-news response.");
  }

  return raw
    .filter(
      (item) =>
        typeof item.headline === "string" &&
        typeof item.url === "string" &&
        typeof item.datetime === "number",
    )
    .map((item) => ({
      headline: item.headline!,
      summary: item.summary ?? "",
      source: item.source ?? "Finnhub news feed",
      url: item.url!,
      publishedAt: new Date(item.datetime! * 1000).toISOString(),
      related: (item.related ?? "")
        .split(",")
        .map((symbol) => symbol.trim().toUpperCase())
        .filter(Boolean),
    }));
}

export async function getCompanyNews(
  symbol: string,
  from: string,
  to: string,
): Promise<MarketNews[]> {
  const cacheKey = `${symbol}:${from}:${to}`;
  const cached = companyNewsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const params = new URLSearchParams({ symbol, from, to });
  const raw = await request<RawNews[]>(
    `/company-news?${params.toString()}`,
  );
  if (!Array.isArray(raw)) {
    throw new Error(`Finnhub returned an invalid company-news response for ${symbol}.`);
  }

  const mapped = raw
    .filter(
      (item) =>
        typeof item.headline === "string" &&
        typeof item.url === "string" &&
        typeof item.datetime === "number",
    )
    .map((item) => ({
      headline: item.headline!,
      summary: item.summary ?? "",
      source: item.source ?? "Finnhub company-news feed",
      url: item.url!,
      publishedAt: new Date(item.datetime! * 1000).toISOString(),
      related: [
        ...new Set([
          ...(item.related ?? "")
            .split(",")
            .map((relatedSymbol) => relatedSymbol.trim().toUpperCase())
            .filter(Boolean),
          symbol,
        ]),
      ],
    }));

  companyNewsCache.set(cacheKey, {
    expiresAt: Date.now() + COMPANY_NEWS_CACHE_TTL_MS,
    data: mapped,
  });
  return mapped;
}

export async function getQuote(symbol: string): Promise<MarketQuote> {
  const cached = quoteCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const params = new URLSearchParams({ symbol });
  const raw = await request<RawQuote>(`/quote?${params.toString()}`);
  if (
    typeof raw.c !== "number" ||
    raw.c <= 0 ||
    typeof raw.dp !== "number" ||
    typeof raw.pc !== "number" ||
    typeof raw.t !== "number" ||
    raw.t <= 0
  ) {
    throw new Error(`Finnhub returned an incomplete quote for ${symbol}.`);
  }
  const quote: MarketQuote = {
    symbol,
    price: raw.c,
    changePercent: raw.dp,
    previousClose: raw.pc,
    asOf: new Date(raw.t * 1000).toISOString(),
  };
  quoteCache.set(symbol, {
    expiresAt: Date.now() + QUOTE_CACHE_TTL_MS,
    data: quote,
  });
  return quote;
}

export async function getBenchmark(symbol: string): Promise<Benchmark> {
  const quote = await getQuote(symbol);
  return {
    symbol,
    close: quote.price,
    changePercent: quote.changePercent,
    asOf: quote.asOf,
  };
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

interface RawMetricResponse {
  metric?: Record<string, unknown>;
}

interface RawEarningsItem {
  period?: string;
  quarter?: number;
  year?: number;
  actual?: number;
  estimate?: number;
  surprisePercent?: number;
}

interface RawCalendarResponse {
  earningsCalendar?: Array<{
    date?: string;
    hour?: string;
    epsEstimate?: number;
  }>;
}

const researchCache = new Map<
  string,
  { expiresAt: number; data: StockResearchMetrics }
>();
const RESEARCH_CACHE_TTL_MS = 10 * 60 * 1000;

interface RawCandleResponse {
  c?: number[];
  s?: string;
}

export async function getRecentCloses(
  symbol: string,
  days = 14,
): Promise<number[]> {
  try {
    const to = Math.floor(Date.now() / 1000);
    const from = to - days * 24 * 60 * 60;
    const params = new URLSearchParams({
      symbol: symbol.trim().toUpperCase(),
      resolution: "D",
      from: String(from),
      to: String(to),
    });
    const raw = await request<RawCandleResponse>(
      `/stock/candle?${params.toString()}`,
    );
    if (raw?.s !== "ok" || !Array.isArray(raw.c)) return [];
    return raw.c.filter((value) => typeof value === "number" && Number.isFinite(value));
  } catch {
    // Finnhub free plans may restrict /stock/candle; fail gracefully
    return [];
  }
}

interface RawRecommendationItem {
  period?: string;
  strongBuy?: number;
  buy?: number;
  hold?: number;
  sell?: number;
  strongSell?: number;
}

export async function getStockResearchMetrics(
  symbol: string,
): Promise<StockResearchMetrics> {
  const normalized = symbol.trim().toUpperCase();
  const cached = researchCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const today = new Date();
  const fromDate = today.toISOString().slice(0, 10);
  const toDate = new Date(today.getTime() + 90 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const [
    metricResult,
    earningsResult,
    calendarResult,
    quoteResult,
    candleResult,
    recResult,
    secResult,
  ] = await Promise.allSettled([
    request<RawMetricResponse>(
      `/stock/metric?symbol=${encodeURIComponent(normalized)}&metric=all`,
    ),
    request<RawEarningsItem[]>(
      `/stock/earnings?symbol=${encodeURIComponent(normalized)}&limit=4`,
    ),
    request<RawCalendarResponse>(
      `/calendar/earnings?symbol=${encodeURIComponent(normalized)}&from=${fromDate}&to=${toDate}`,
    ),
    getQuote(normalized),
    getRecentCloses(normalized, 30),
    request<RawRecommendationItem[]>(
      `/stock/recommendation?symbol=${encodeURIComponent(normalized)}`,
    ),
    getRecentSecFilings(normalized, 6),
  ]);

  const m =
    metricResult.status === "fulfilled" && metricResult.value?.metric
      ? metricResult.value.metric
      : {};

  const earningsHistory: EarningsQuarter[] =
    earningsResult.status === "fulfilled" && Array.isArray(earningsResult.value)
      ? earningsResult.value
          .slice(0, 4)
          .map((item) => ({
            period: typeof item.period === "string" ? item.period : "",
            quarter: asNumber(item.quarter),
            year: asNumber(item.year),
            actual: asNumber(item.actual),
            estimate: asNumber(item.estimate),
            surprisePercent: asNumber(item.surprisePercent),
          }))
          .reverse()
      : [];

  let nextEarnings: UpcomingEarnings | null = null;
  if (
    calendarResult.status === "fulfilled" &&
    Array.isArray(calendarResult.value?.earningsCalendar)
  ) {
    const upcoming = calendarResult.value.earningsCalendar
      .filter((item) => typeof item.date === "string" && item.date >= fromDate)
      .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))[0];
    if (upcoming?.date) {
      const targetMs = Date.parse(`${upcoming.date}T00:00:00Z`);
      const todayMs = Date.parse(`${fromDate}T00:00:00Z`);
      const daysAway = Math.max(
        0,
        Math.round((targetMs - todayMs) / (24 * 60 * 60 * 1000)),
      );
      nextEarnings = {
        date: upcoming.date,
        daysAway,
        hour: typeof upcoming.hour === "string" ? upcoming.hour : null,
        epsEstimate: asNumber(upcoming.epsEstimate),
      };
    }
  }

  const liveQuote =
    quoteResult.status === "fulfilled" ? quoteResult.value : null;
  const sparkline =
    candleResult.status === "fulfilled" ? candleResult.value : [];

  let analystConsensus: AnalystConsensus | null = null;
  if (
    recResult.status === "fulfilled" &&
    Array.isArray(recResult.value) &&
    recResult.value[0]
  ) {
    const latestRec = recResult.value[0];
    analystConsensus = {
      period: typeof latestRec.period === "string" ? latestRec.period : "",
      strongBuy: asNumber(latestRec.strongBuy) ?? 0,
      buy: asNumber(latestRec.buy) ?? 0,
      hold: asNumber(latestRec.hold) ?? 0,
      sell: asNumber(latestRec.sell) ?? 0,
      strongSell: asNumber(latestRec.strongSell) ?? 0,
    };
  }

  const secFilings = secResult.status === "fulfilled" ? secResult.value : [];

  const data: StockResearchMetrics = {
    symbol: normalized,
    fetchedAt: new Date().toISOString(),
    price: liveQuote?.price ?? null,
    changePercent: liveQuote?.changePercent ?? null,
    previousClose: liveQuote?.previousClose ?? null,
    priceAsOf: liveQuote?.asOf ?? null,
    sparkline,
    marketCapMillions: asNumber(m.marketCapitalization),
    peTtm: asNumber(m.peTTM) ?? asNumber(m.peBasicExclExtraTTM),
    forwardPe: asNumber(m.forwardPE),
    psTtm: asNumber(m.psTTM),
    dividendYield: asNumber(m.dividendYieldIndicatedAnnual),
    revenueGrowthYoy: asNumber(m.revenueGrowthTTMYoy),
    netMarginTtm: asNumber(m.netProfitMarginTTM),
    roeTtm: asNumber(m.roeTTM),
    debtToEquity: asNumber(m["totalDebt/totalEquityQuarterly"]),
    beta: asNumber(m.beta),
    week52High: asNumber(m["52WeekHigh"]),
    week52Low: asNumber(m["52WeekLow"]),
    ma50: asNumber(m["50DayMovingAverage"]),
    ma200: asNumber(m["200DayMovingAverage"]),
    return5d: asNumber(m["5DayPriceReturnDaily"]),
    return13w: asNumber(m["13WeekPriceReturnDaily"]),
    return26w: asNumber(m["26WeekPriceReturnDaily"]),
    returnYtd: asNumber(m.yearToDatePriceReturnDaily),
    return52w: asNumber(m["52WeekPriceReturnDaily"]),
    earningsHistory,
    nextEarnings,
    analystConsensus,
    secFilings,
  };

  researchCache.set(normalized, {
    expiresAt: Date.now() + RESEARCH_CACHE_TTL_MS,
    data,
  });
  return data;
}
