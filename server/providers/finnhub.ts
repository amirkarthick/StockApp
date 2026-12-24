import { config } from "../config.js";
import type { Benchmark, MarketNews, MarketQuote } from "../types.js";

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

async function request<T>(path: string): Promise<T> {
  if (!config.finnhubApiKey) {
    throw new Error("Finnhub is not configured. Set FINNHUB_API_KEY in .env.");
  }

  const separator = path.includes("?") ? "&" : "?";
  const response = await fetch(
    `${baseUrl}${path}${separator}token=${encodeURIComponent(config.finnhubApiKey)}`,
    { signal: AbortSignal.timeout(15_000) },
  );
  if (!response.ok) {
    throw new Error(`Finnhub request failed with HTTP ${response.status}.`);
  }
  return (await response.json()) as T;
}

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
  const params = new URLSearchParams({ symbol, from, to });
  const raw = await request<RawNews[]>(
    `/company-news?${params.toString()}`,
  );
  if (!Array.isArray(raw)) {
    throw new Error(`Finnhub returned an invalid company-news response for ${symbol}.`);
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
}

export async function getQuote(symbol: string): Promise<MarketQuote> {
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
  return {
    symbol,
    price: raw.c,
    changePercent: raw.dp,
    previousClose: raw.pc,
    asOf: new Date(raw.t * 1000).toISOString(),
  };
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
