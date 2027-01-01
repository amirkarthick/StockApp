import { config, isMarketConfigured } from "./config.js";
import {
  beginDelivery,
  finishDelivery,
  getActiveSubscribers,
  getBriefingId,
  getRecentBriefings,
  saveBriefing,
} from "./db.js";
import { analyzeHeadlineSentimentsWithGemini } from "./ai-sentiment.js";
import { getArticleKey, scoreAllCandidates } from "./analysis.js";
import {
  articleMatchesTicker,
  getAllSectorEtfs,
  getCompanySector,
  getSectorEtf,
} from "./company-names.js";
import {
  computeRoundedSpread,
  MAX_CANDIDATE_POOL,
  MAX_NEWS_AGE_HOURS,
  MAX_SHORTLIST_SIZE,
} from "./methodology.js";
import {
  getCompanyNews,
  getBenchmark,
  getQuote,
  getMarketNews,
  getRecentCloses,
} from "./providers/finnhub.js";
import { sendDailyBriefingEmail } from "./mail.js";
import type {
  Benchmark,
  DailyBriefing,
  MarketNews,
  MarketQuote,
} from "./types.js";

async function mapConcurrent<T, R>(
  values: T[],
  concurrency: number,
  worker: (value: T) => Promise<R>,
): Promise<Array<PromiseSettledResult<R>>> {
  const results: Array<PromiseSettledResult<R>> = new Array(values.length);
  let nextIndex = 0;

  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, async () => {
      while (nextIndex < values.length) {
        const index = nextIndex++;
        const value = values[index];
        if (value === undefined) continue;
        try {
          results[index] = { status: "fulfilled", value: await worker(value) };
        } catch (reason) {
          results[index] = { status: "rejected", reason };
        }
      }
    }),
  );
  return results;
}

async function runStagedBatches<T, R>(
  values: T[],
  batchSize: number,
  concurrency: number,
  delayMs: number,
  worker: (value: T) => Promise<R>,
): Promise<Array<PromiseSettledResult<R>>> {
  const results: Array<PromiseSettledResult<R>> = [];
  for (let start = 0; start < values.length; start += batchSize) {
    const batch = values.slice(start, start + batchSize);
    const batchResults = await mapConcurrent(batch, concurrency, worker);
    results.push(...batchResults);
    if (start + batchSize < values.length && delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return results;
}
function localDate(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const dateParts = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
}

function marketOverview(benchmarks: Benchmark[]): string {
  if (benchmarks.length === 0) {
    throw new Error("No market quotes were available; briefing not generated.");
  }
  return `Latest reported daily moves: ${benchmarks
    .map(
      (item) =>
        `${item.symbol} ${item.changePercent >= 0 ? "+" : ""}${item.changePercent.toFixed(1)}%`,
    )
    .join(", ")}. Quotes are timestamped by Finnhub and may reflect the last completed session.`;
}

async function buildBriefing(): Promise<DailyBriefing> {
  if (!isMarketConfigured) {
    throw new Error(
      "Market data is not configured. Set FINNHUB_API_KEY in .env before generating a briefing.",
    );
  }

  const warnings: string[] = [];
  const recentCutoff = Date.now() - MAX_NEWS_AGE_HOURS * 60 * 60 * 1000;
  const toDate = new Date().toISOString().slice(0, 10);
  const fromDate = new Date(recentCutoff).toISOString().slice(0, 10);
  const newsBySymbol = new Map<string, MarketNews[]>();
  let recentGeneralNews: MarketNews[] = [];
  try {
    recentGeneralNews = (await getMarketNews()).filter(
      (article) => Date.parse(article.publishedAt) >= recentCutoff,
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "General market-news request failed.";
    warnings.push(`General market-news feed unavailable: ${message}`);
  }

  const companyNewsResults = await runStagedBatches(
    config.stockUniverse,
    20,
    3,
    350,
    (symbol) => getCompanyNews(symbol, fromDate, toDate),
  );
  const companyNewsFailures: string[] = [];
  companyNewsResults.forEach((result, index) => {
    const symbol = config.stockUniverse[index];
    if (!symbol) return;
    if (result.status === "rejected") {
      companyNewsFailures.push(symbol);
      return;
    }
    const current = result.value.filter(
      (article) =>
        Date.parse(article.publishedAt) >= recentCutoff &&
        articleMatchesTicker(symbol, article.headline, article.summary),
    );
    if (current.length > 0) {
      const deduplicated = new Map(
        current.map((article) => [getArticleKey(article), article]),
      );
      newsBySymbol.set(symbol, [...deduplicated.values()]);
    }
  });
  if (companyNewsFailures.length > 0) {
    warnings.push(
      `Company news unavailable for ${companyNewsFailures.length} configured ticker${companyNewsFailures.length === 1 ? "" : "s"}: ${companyNewsFailures.slice(0, 5).join(", ")}${companyNewsFailures.length > 5 ? ", and others" : ""}.`,
    );
  }

  const candidates = [...newsBySymbol.entries()]
    .sort(
      ([symbolA, articlesA], [symbolB, articlesB]) =>
        articlesB.length - articlesA.length || symbolA.localeCompare(symbolB),
    )
    .slice(0, MAX_CANDIDATE_POOL);
  const quoteResults = await mapConcurrent(candidates, 5, ([symbol]) =>
    getQuote(symbol),
  );
  const candidateInputs: Array<{
    ticker: string;
    quote: MarketQuote;
    articles: MarketNews[];
  }> = [];

  quoteResults.forEach((result, index) => {
    const candidate = candidates[index];
    if (!candidate) return;
    if (result?.status === "fulfilled") {
      candidateInputs.push({
        ticker: candidate[0],
        articles: candidate[1],
        quote: result.value,
      });
    } else if (result?.status === "rejected") {
      warnings.push(`Quote unavailable for ${candidate[0]}.`);
    }
  });

  const benchmarkSymbols = ["SPY", "QQQ", "DIA", "IWM"];
  const benchmarkResults = await mapConcurrent(benchmarkSymbols, 4, (symbol) =>
    getBenchmark(symbol),
  );
  const benchmarks = benchmarkResults.flatMap((result, index) => {
    if (result.status === "fulfilled") return [result.value];
    warnings.push(`Market benchmark data unavailable for ${benchmarkSymbols[index]}.`);
    return [];
  });
  const marketSummary = marketOverview(benchmarks);
  const spyChange = benchmarks.find((item) => item.symbol === "SPY")?.changePercent;
  if (spyChange === undefined) {
    throw new Error("SPY benchmark is unavailable; daily stock ranking not generated.");
  }
  const aiSentiments = await analyzeHeadlineSentimentsWithGemini(candidateInputs);
  const { picks: rawPicks, summaries } = scoreAllCandidates(
    candidateInputs,
    MAX_SHORTLIST_SIZE,
    spyChange,
    aiSentiments,
  );
  const sectorEtfSymbols = getAllSectorEtfs();
  const [sectorEtfResults, candleResults] = await Promise.all([
    mapConcurrent(sectorEtfSymbols, 4, (symbol) => getQuote(symbol)),
    mapConcurrent(rawPicks, 5, (pick) => getRecentCloses(pick.ticker, 14)),
  ]);
  const sectorEtfChanges = new Map<string, number>();
  sectorEtfResults.forEach((result, index) => {
    const etfSymbol = sectorEtfSymbols[index];
    if (etfSymbol && result.status === "fulfilled") {
      sectorEtfChanges.set(etfSymbol, result.value.changePercent);
    }
  });

  const picks = rawPicks.map((pick, index) => {
    const res = candleResults[index];
    const sparkline =
      res?.status === "fulfilled" && res.value.length >= 2
        ? res.value
        : undefined;
    const sector = pick.sector ?? getCompanySector(pick.ticker);
    const sectorEtf = getSectorEtf(sector);
    const sectorEtfChange = sectorEtf
      ? sectorEtfChanges.get(sectorEtf)
      : undefined;
    const relativeToSectorPercent =
      sectorEtfChange !== undefined
        ? computeRoundedSpread(pick.changePercent, sectorEtfChange)
        : undefined;
    return {
      ...pick,
      ...(sparkline ? { sparkline } : {}),
      ...(sectorEtf && sectorEtfChange !== undefined
        ? {
            sectorEtf,
            sectorEtfChangePercent: sectorEtfChange,
            relativeToSectorPercent,
          }
        : {}),
    };
  });
  if (picks.length === 0) {
    warnings.push(
      "No stocks in the configured universe had both recent company-specific news and a valid quote above the research threshold.",
    );
  }

  const benchmarkAsOf = benchmarks.map((item) => item.asOf);
  const pickAsOf = picks.map((pick) => pick.priceAsOf);
  const dataAsOf = [...benchmarkAsOf, ...pickAsOf].sort().at(-1);
  if (!dataAsOf) throw new Error("No usable market data was returned.");

  return {
    date: localDate(config.scheduleTimeZone),
    generatedAt: new Date().toISOString(),
    dataAsOf,
    sourceCoverage:
      `Finnhub general-market and company-news feeds plus quote endpoints; the screen checks ${config.stockUniverse.length} configured liquid U.S. stocks and ranks up to ${MAX_CANDIDATE_POOL} news-covered candidates. Coverage is not exhaustive; daily percentage changes and timestamps are provider-reported. General market-news feed returned ${recentGeneralNews.length} recent headlines.`,
    marketSummary,
    benchmarks,
    picks,
    candidates: summaries,
    warnings,
  };
}

async function deliverBriefing(briefing: DailyBriefing): Promise<{
  sent: number;
  failed: number;
}> {
  const briefingId = await getBriefingId(briefing.date);
  if (briefingId === undefined) {
    throw new Error("Saved briefing could not be found for email delivery.");
  }

  const recent = await getRecentBriefings(5).catch(() => []);
  const previousBriefing =
    recent.find((item) => item.date < briefing.date) ?? null;

  let sent = 0;
  let failed = 0;
  for (const subscriber of await getActiveSubscribers()) {
    if (!(await beginDelivery(briefingId, subscriber.id))) continue;
    try {
      await sendDailyBriefingEmail(
        subscriber.email,
        briefing,
        subscriber.unsubscribe_token_hash,
        subscriber.watchedTickers,
        previousBriefing,
      );
      await finishDelivery(briefingId, subscriber.id);
      sent += 1;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown email delivery error.";
      await finishDelivery(briefingId, subscriber.id, message);
      console.error(`Email delivery failed for subscriber ${subscriber.id}: ${message}`);
      failed += 1;
    }
  }
  return { sent, failed };
}

export async function runDailyBriefing(): Promise<{
  briefing: DailyBriefing;
  delivery: { sent: number; failed: number };
}> {
  const briefing = await buildBriefing();
  await saveBriefing(briefing);
  const delivery = await deliverBriefing(briefing);
  console.info(
    `Briefing ${briefing.date} generated with ${briefing.picks.length} ideas; ${delivery.sent} emails sent, ${delivery.failed} failed.`,
  );
  return { briefing, delivery };
}
