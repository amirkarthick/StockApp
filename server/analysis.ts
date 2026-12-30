import {
  articleMatchesTicker,
  getCompanySector,
} from "./company-names.js";
import type { AiHeadlineSentiment } from "./ai-sentiment.js";
import {
  computeRoundedSpread,
  computeSignalScore,
  NEGATIVE_TERMS,
  POSITIVE_TERMS,
  roundOneDecimal,
  SCORE_THRESHOLD,
  SCORING_WEIGHTS,
} from "./methodology.js";
import type {
  CandidateSummary,
  MarketNews,
  MarketQuote,
  ScoreBreakdown,
  StockPick,
} from "./types.js";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function findMatchingTerms(text: string, terms: readonly string[]): string[] {
  const lower = text.toLowerCase();
  const matched: string[] = [];
  for (const term of terms) {
    const regex = new RegExp(`\\b${escapeRegExp(term)}\\b`, "i");
    if (regex.test(lower)) matched.push(term);
  }
  return matched;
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

function classifyTone(articles: MarketNews[]): {
  tone: StockPick["newsTone"];
  positiveCount: number;
  negativeCount: number;
  positiveMatches: string[];
  negativeMatches: string[];
  negativeHeadline?: string;
} {
  let positiveCount = 0;
  let negativeCount = 0;
  const positiveMatchesSet = new Set<string>();
  const negativeMatchesSet = new Set<string>();
  let negativeHeadline: string | undefined;

  for (const article of articles) {
    const text = `${article.headline} ${article.summary}`;
    const pos = findMatchingTerms(text, POSITIVE_TERMS);
    const neg = findMatchingTerms(text, NEGATIVE_TERMS);
    positiveCount += pos.length;
    negativeCount += neg.length;
    pos.forEach((t) => positiveMatchesSet.add(t));
    neg.forEach((t) => negativeMatchesSet.add(t));
    if (neg.length > 0 && !negativeHeadline) {
      negativeHeadline = article.headline;
    }
  }

  const total = positiveCount + negativeCount;
  const positiveMatches = [...positiveMatchesSet];
  const negativeMatches = [...negativeMatchesSet];
  if (total === 0) {
    return {
      tone: "neutral",
      positiveCount,
      negativeCount,
      positiveMatches,
      negativeMatches,
      negativeHeadline,
    };
  }

  const tone =
    positiveCount > negativeCount
      ? "positive"
      : negativeCount > positiveCount
        ? "negative"
        : "mixed";
  return {
    tone,
    positiveCount,
    negativeCount,
    positiveMatches,
    negativeMatches,
    negativeHeadline,
  };
}

function shortenHeadline(headline: string, maxLength = 78): string {
  const cleaned = headline.trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

export function scoreCandidate(
  ticker: string,
  quote: MarketQuote,
  articles: MarketNews[],
  marketChangePercent = 0,
  aiSentiment?: AiHeadlineSentiment,
): StockPick | null {
  if (
    articles.length === 0 ||
    !Number.isFinite(quote.price) ||
    quote.price <= 0 ||
    !Number.isFinite(quote.changePercent)
  ) {
    return null;
  }

  // Filter to directly matching articles when any exist; otherwise keep empty and skip
  const directArticles = articles.filter((article) =>
    articleMatchesTicker(ticker, article.headline, article.summary),
  );
  const relevantArticles = directArticles.length > 0 ? directArticles : [];
  if (relevantArticles.length === 0) {
    return null;
  }

  const kwTone = classifyTone(relevantArticles);
  const stockRounded = roundOneDecimal(quote.changePercent);
  const spyRounded = roundOneDecimal(marketChangePercent);
  const relativeChangePercent = computeRoundedSpread(
    quote.changePercent,
    marketChangePercent,
  );
  const baseScore = computeSignalScore({
    pos: kwTone.positiveCount,
    neg: kwTone.negativeCount,
    stockPct: quote.changePercent,
    spyPct: marketChangePercent,
    articleCount: relevantArticles.length,
  });

  const usingAi = Boolean(aiSentiment);
  const finalToneScore = aiSentiment
    ? aiSentiment.sentimentScore
    : baseScore.tone;
  const finalToneLabel = aiSentiment ? aiSentiment.tone : kwTone.tone;
  const score = Math.round(
    finalToneScore * SCORING_WEIGHTS.tone +
      baseScore.market * SCORING_WEIGHTS.market +
      baseScore.coverage * SCORING_WEIGHTS.coverage,
  );

  const positiveMatches = aiSentiment?.positiveDrivers.length
    ? aiSentiment.positiveDrivers
    : kwTone.positiveMatches;
  const negativeMatches = aiSentiment?.riskDrivers.length
    ? aiSentiment.riskDrivers
    : kwTone.negativeMatches;
  const riskHeadline = aiSentiment?.keyRiskHeadline ?? kwTone.negativeHeadline;

  const scoreBreakdown: ScoreBreakdown = {
    toneScore: Math.round(finalToneScore),
    marketScore: baseScore.components.market,
    coverageScore: baseScore.components.coverage,
    positiveMatches,
    negativeMatches,
    articleCount: relevantArticles.length,
    toneMethod: usingAi ? "gemini" : "keywords",
  };

  const reasons = [
    `${relevantArticles.length} directly matched recent headline${relevantArticles.length === 1 ? "" : "s"}; ${usingAi ? "context-aware" : "keyword"} tone is ${finalToneLabel}${positiveMatches.length > 0 ? ` (${positiveMatches.slice(0, 3).join(", ")})` : ""}.`,
    `Latest quote shows a ${stockRounded >= 0 ? "+" : ""}${stockRounded.toFixed(1)}% daily move versus SPY at ${spyRounded >= 0 ? "+" : ""}${spyRounded.toFixed(1)}%.`,
    `Relative daily spread is ${relativeChangePercent >= 0 ? "+" : ""}${relativeChangePercent.toFixed(1)} pp versus SPY.`,
  ];

  const risks: string[] = [];
  if (negativeMatches.length > 0) {
    const terms = negativeMatches
      .slice(0, 3)
      .map((term) => `"${term}"`)
      .join(", ");
    const snippet = riskHeadline
      ? ` — e.g., "${shortenHeadline(riskHeadline)}"`
      : "";
    risks.push(`Contrary headline signal (${terms})${snippet}.`);
  }
  if (quote.changePercent < -5) {
    risks.push(
      `Sharp single-day decline of ${stockRounded.toFixed(1)}% signals elevated downside volatility.`,
    );
  } else if (relativeChangePercent < 0) {
    risks.push(
      `Trailed SPY by ${Math.abs(relativeChangePercent).toFixed(1)} pp in the latest session despite news interest.`,
    );
  }
  if (Math.abs(relativeChangePercent) > 5) {
    risks.push(
      `Move diverged sharply (${relativeChangePercent >= 0 ? "+" : ""}${relativeChangePercent.toFixed(1)} pp) from the broad market.`,
    );
  }
  if (relevantArticles.length <= 2) {
    risks.push(
      `Thin coverage (${relevantArticles.length} direct headline${relevantArticles.length === 1 ? "" : "s"}); signal rests on limited reporting.`,
    );
  }
  if (risks.length === 0) {
    risks.push(
      "Screens headline tone and daily momentum only — does not evaluate valuation, earnings quality, or suitability.",
    );
  }

  return {
    rank: 0,
    ticker,
    sector: getCompanySector(ticker),
    ...(aiSentiment?.thesis ? { thesis: aiSentiment.thesis } : {}),
    price: quote.price,
    previousClose: quote.previousClose,
    priceAsOf: quote.asOf,
    score,
    scoreLabel: "Research signal score — not a probability",
    scoreBreakdown,
    changePercent: quote.changePercent,
    relativeChangePercent,
    newsTone: finalToneLabel,
    reasons,
    risks,
    articles: [...relevantArticles]
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, 4)
      .map(({ headline, source, url, publishedAt }) => ({
        headline,
        source,
        url,
        publishedAt,
      })),
  };
}

export function deduplicatePickArticles(picks: StockPick[]): StockPick[] {
  const seenKeys = new Set<string>();
  return picks.map((pick) => {
    const uniqueArticles = pick.articles.filter((article) => {
      const key = getArticleKey(article);
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });
    return {
      ...pick,
      articles: uniqueArticles,
    };
  });
}

export function scoreAllCandidates(
  candidates: Array<{
    ticker: string;
    quote: MarketQuote;
    articles: MarketNews[];
  }>,
  limit = 10,
  marketChangePercent = 0,
  aiSentiments?: Map<string, AiHeadlineSentiment>,
): { picks: StockPick[]; summaries: CandidateSummary[] } {
  const scored = candidates
    .map((candidate) =>
      scoreCandidate(
        candidate.ticker,
        candidate.quote,
        candidate.articles,
        marketChangePercent,
        aiSentiments?.get(candidate.ticker),
      ),
    )
    .filter((pick): pick is StockPick => pick !== null)
    .sort((a, b) => b.score - a.score || a.ticker.localeCompare(b.ticker));

  const qualifying = scored.filter((pick) => pick.score >= SCORE_THRESHOLD);
  const picks = deduplicatePickArticles(
    qualifying
      .slice(0, limit)
      .map((pick, index) => ({ ...pick, rank: index + 1 })),
  );
  const pickedTickers = new Set(picks.map((pick) => pick.ticker));

  const summaries: CandidateSummary[] = scored.map((item) => ({
    ticker: item.ticker,
    sector: item.sector ?? getCompanySector(item.ticker),
    price: item.price,
    previousClose: item.previousClose,
    changePercent: item.changePercent,
    relativeChangePercent: item.relativeChangePercent,
    score: item.score,
    newsTone: item.newsTone,
    articleCount: item.scoreBreakdown?.articleCount ?? item.articles.length,
    status: pickedTickers.has(item.ticker)
      ? "picked"
      : item.score >= SCORE_THRESHOLD
        ? "outside-top-10"
        : "below-threshold",
  }));

  return { picks, summaries };
}

export function rankCandidates(
  candidates: Array<{
    ticker: string;
    quote: MarketQuote;
    articles: MarketNews[];
  }>,
  limit = 10,
  marketChangePercent = 0,
): StockPick[] {
  return scoreAllCandidates(candidates, limit, marketChangePercent).picks;
}
