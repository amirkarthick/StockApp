import type { MarketNews, MarketQuote, StockPick } from "./types.js";

const positiveTerms = [
  "beats",
  "beat",
  "growth",
  "record",
  "upgrade",
  "upgraded",
  "raises",
  "raised",
  "surge",
  "surges",
  "strong",
  "profit",
  "profits",
  "approval",
  "approved",
  "partnership",
  "buyback",
  "bullish",
  "outperform",
];

const negativeTerms = [
  "misses",
  "missed",
  "downgrade",
  "downgraded",
  "cuts",
  "cut",
  "probe",
  "investigation",
  "lawsuit",
  "recall",
  "warning",
  "weak",
  "loss",
  "losses",
  "layoffs",
  "decline",
  "drops",
  "plunge",
  "bearish",
  "underperform",
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function classifyTone(
  articles: MarketNews[],
): { tone: StockPick["newsTone"]; score: number; negativeCount: number } {
  let positiveCount = 0;
  let negativeCount = 0;

  for (const article of articles) {
    const text = `${article.headline} ${article.summary}`.toLowerCase();
    positiveCount += positiveTerms.filter((term) => text.includes(term)).length;
    negativeCount += negativeTerms.filter((term) => text.includes(term)).length;
  }

  const total = positiveCount + negativeCount;
  if (total === 0) return { tone: "neutral", score: 50, negativeCount };

  const score = clamp(
    50 + ((positiveCount - negativeCount) / total) * 38,
    10,
    90,
  );
  const tone =
    positiveCount > negativeCount
      ? "positive"
      : negativeCount > positiveCount
        ? "negative"
        : "mixed";
  return { tone, score, negativeCount };
}

export function scoreCandidate(
  ticker: string,
  quote: MarketQuote,
  articles: MarketNews[],
  marketChangePercent = 0,
): StockPick | null {
  if (
    articles.length === 0 ||
    !Number.isFinite(quote.price) ||
    quote.price <= 0 ||
    !Number.isFinite(quote.changePercent)
  ) {
    return null;
  }

  const tone = classifyTone(articles);
  const relativeChangePercent = quote.changePercent - marketChangePercent;
  const marketScore = clamp(50 + relativeChangePercent * 4, 0, 100);
  const coverageScore = clamp(45 + articles.length * 8, 45, 100);
  const score = Math.round(
    tone.score * 0.5 + marketScore * 0.35 + coverageScore * 0.15,
  );

  const reasons = [
    `${articles.length} recent provider-matched headline${articles.length === 1 ? "" : "s"}; simple keyword tone is ${tone.tone}.`,
    `The latest quote shows a ${quote.changePercent >= 0 ? "+" : ""}${quote.changePercent.toFixed(1)}% daily move versus SPY at ${marketChangePercent >= 0 ? "+" : ""}${marketChangePercent.toFixed(1)}%.`,
    `Relative daily performance is ${relativeChangePercent >= 0 ? "+" : ""}${relativeChangePercent.toFixed(1)} percentage points versus SPY.`,
  ];
  const risks = [
    ...(tone.negativeCount > 0
      ? ["Recent coverage contains negative or contrary headline terms; review the linked articles."]
      : []),
    ...(quote.changePercent < -5
      ? ["The latest reported daily price move is sharply negative and may signal elevated risk."]
      : []),
    ...(Math.abs(relativeChangePercent) > 5
      ? ["The stock's daily move differs materially from the broad-market benchmark."]
      : []),
  ];
  if (risks.length === 0) {
    risks.push(
      "This rules-based screen does not evaluate valuation, suitability, or future returns.",
    );
  }

  return {
    rank: 0,
    ticker,
    price: quote.price,
    priceAsOf: quote.asOf,
    score,
    scoreLabel: "Research signal score — not a probability",
    changePercent: quote.changePercent,
    relativeChangePercent,
    newsTone: tone.tone,
    reasons,
    risks,
    articles: [...articles]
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

export function rankCandidates(
  candidates: Array<{
    ticker: string;
    quote: MarketQuote;
    articles: MarketNews[];
  }>,
  limit = 10,
  marketChangePercent = 0,
): StockPick[] {
  return candidates
    .map((candidate) =>
      scoreCandidate(
        candidate.ticker,
        candidate.quote,
        candidate.articles,
        marketChangePercent,
      ),
    )
    .filter((pick): pick is StockPick => pick !== null && pick.score >= 55)
    .sort((a, b) => b.score - a.score || a.ticker.localeCompare(b.ticker))
    .slice(0, limit)
    .map((pick, index) => ({ ...pick, rank: index + 1 }));
}
