import assert from "node:assert/strict";
import test from "node:test";
import { rankCandidates, scoreCandidate } from "./analysis.js";
import { computeSignalScore, formatScheduleLabel } from "./methodology.js";
import type { MarketNews, MarketQuote } from "./types.js";

function quote(symbol: string, changePercent: number): MarketQuote {
  return {
    symbol,
    price: 100,
    changePercent,
    previousClose: 98,
    asOf: "2026-01-25T15:30:00.000Z",
  };
}

function article(
  ticker: string,
  headline: string,
  url = "https://finnhub.io/api/news?id=story-1",
): MarketNews {
  return {
    headline,
    summary: "",
    source: "Example News",
    url,
    publishedAt: "2026-01-25T12:00:00.000Z",
    related: [ticker],
  };
}

test("does not rank a ticker without recent related news or a valid quote", () => {
  assert.equal(scoreCandidate("ABC", quote("ABC", 2), []), null);
  assert.equal(
    scoreCandidate(
      "ABC",
      { ...quote("ABC", 2), price: 0 },
      [article("ABC", "ABC reports growth")],
    ),
    null,
  );
});

test("combines news and market signals and attaches evidence-backed reasons", () => {
  const pick = scoreCandidate("ABC", quote("ABC", 6), [
    article("ABC", "ABC reports record growth", "https://example.com/1"),
    article("ABC", "Analysts upgrade ABC strong outlook", "https://example.com/2"),
  ]);

  assert.ok(pick);
  assert.equal(pick.newsTone, "positive");
  assert.equal(pick.articles.length, 2);
  assert.equal(pick.reasons.length, 3);
  assert.ok(pick.score >= 0 && pick.score <= 100);
  assert.ok(pick.scoreBreakdown);
  assert.equal(pick.scoreBreakdown.toneScore > 50, true);
});

test("ranks highest-scoring candidates and caps the result count", () => {
  const picks = rankCandidates(
    [
      {
        ticker: "AAA",
        quote: quote("AAA", -12),
        articles: [article("AAA", "AAA misses estimates, reports losses", "https://example.com/a")],
      },
      {
        ticker: "BBB",
        quote: quote("BBB", 8),
        articles: [article("BBB", "BBB beats estimates with record growth", "https://example.com/b")],
      },
    ],
    1,
  );

  assert.equal(picks.length, 1);
  assert.equal(picks[0]?.ticker, "BBB");
  assert.equal(picks[0]?.rank, 1);
});

test("does not force weak negative candidates into the shortlist", () => {
  const picks = rankCandidates([
    {
      ticker: "RISK",
      quote: quote("RISK", -15),
      articles: [
        article("RISK", "RISK misses estimates after regulatory probe"),
      ],
    },
  ]);

  assert.deepEqual(picks, []);
});

test("scores momentum relative to the broad-market benchmark", () => {
  const marketNews = [article("ABC", "ABC reports record growth")];
  const withFlatMarket = scoreCandidate("ABC", quote("ABC", 6), marketNews, 0);
  const withRisingMarket = scoreCandidate("ABC", quote("ABC", 6), marketNews, 10);

  assert.ok(withFlatMarket);
  assert.ok(withRisingMarket);
  assert.ok(withFlatMarket.score > withRisingMarket.score);
  assert.match(withRisingMarket.reasons[1] ?? "", /versus SPY at \+10\.0%/);
});

test("computes spread from rounded values to prevent rounding discrepancies", () => {
  // GS +0.44% -> displays +0.4%, SPY +0.76% -> displays +0.8%, spread should be -0.4 pp (not -0.3 pp)
  const gs = scoreCandidate(
    "GS",
    quote("GS", 0.44),
    [article("GS", "Goldman Sachs beats profit outlook")],
    0.76,
  );
  assert.ok(gs);
  assert.equal(gs.relativeChangePercent, -0.4);
  assert.match(gs.reasons[2] ?? "", /-0\.4 pp versus SPY/);

  // AAPL +0.94% -> displays +0.9%, SPY +0.76% -> displays +0.8%, spread should be +0.1 pp (not +0.2 pp)
  const aapl = scoreCandidate(
    "AAPL",
    quote("AAPL", 0.94),
    [article("AAPL", "Apple surges on strong iPhone demand")],
    0.76,
  );
  assert.ok(aapl);
  assert.equal(aapl.relativeChangePercent, 0.1);
  assert.match(aapl.reasons[2] ?? "", /\+0\.1 pp versus SPY/);
});

test("filters tangential articles and deduplicates by article ID across picks", () => {
  const sharedUrl = "https://finnhub.io/api/news?id=shared-apple-1";
  const picks = rankCandidates([
    {
      ticker: "AAPL",
      quote: quote("AAPL", 3),
      articles: [
        article("AAPL", "Apple reclaims most valuable company title", sharedUrl),
        article("AAPL", "Apple raises iPhone production outlook", "https://finnhub.io/api/news?id=aapl-2"),
      ],
    },
    {
      ticker: "MSFT",
      quote: quote("MSFT", 2.5),
      articles: [
        // Shares the exact same article ID (mentions Microsoft and Apple)
        article("MSFT", "Apple reclaims most valuable company title ahead of Microsoft", sharedUrl),
        article("MSFT", "Microsoft Azure posts strong growth", "https://finnhub.io/api/news?id=msft-2"),
      ],
    },
    {
      ticker: "MRK",
      quote: quote("MRK", 1),
      articles: [
        // Tangential Eli Lilly article should not match MRK
        article("MRK", "Eli Lilly expands Mounjaro manufacturing plant", "https://finnhub.io/api/news?id=lly-1"),
      ],
    },
  ]);

  assert.equal(picks.some((p) => p.ticker === "MRK"), false);
  const allUrls = picks.flatMap((p) => p.articles.map((a) => a.url));
  assert.equal(allUrls.filter((u) => u === sharedUrl).length, 1);
});

test("cites specific negative keyword trigger and headline snippet in risks", () => {
  const pick = scoreCandidate("NVDA", quote("NVDA", 2), [
    article("NVDA", "NVIDIA surges on strong record growth", "https://example.com/1"),
    article("NVDA", "NVIDIA faces supply warning after analyst downgrade", "https://example.com/2"),
  ]);

  assert.ok(pick);
  assert.equal(
    pick.risks.some((r) => r.includes("warning") || r.includes("downgrade")),
    true,
  );
  assert.equal(
    pick.risks.some((r) => r.includes("Recent coverage contains negative or contrary headline terms")),
    false,
  );
});

test("formats cron schedule into plain English", () => {
  assert.equal(
    formatScheduleLabel("0 8,13,18 * * 1-5", "America/New_York"),
    "Weekdays at 8:00 AM, 1:00 PM, and 6:00 PM ET",
  );
  assert.equal(
    formatScheduleLabel("0 8 * * 1-5", "America/New_York"),
    "Weekdays at 8:00 AM ET",
  );
});

test("computeSignalScore applies smoothed tone, relative momentum, and 0-100 coverage", () => {
  // Neutral / zero-keyword case (no NaN)
  const neutral = computeSignalScore({
    pos: 0,
    neg: 0,
    stockPct: 0,
    spyPct: 0,
    articleCount: 0,
  });
  assert.equal(neutral.components.tone, 50);
  assert.equal(neutral.components.market, 50);
  assert.equal(neutral.components.coverage, 0);
  assert.equal(neutral.score, 43);

  // Single positive keyword is dampened by +2 smoothing (63 instead of 88)
  const single = computeSignalScore({
    pos: 1,
    neg: 0,
    stockPct: 1,
    spyPct: 1,
    articleCount: 1,
  });
  assert.equal(single.components.tone, 63);
  assert.equal(single.components.market, 50);
  assert.equal(single.components.coverage, 14);
  assert.equal(single.score, 51);

  // Saturation at 8 articles & strong positive consensus
  const strong = computeSignalScore({
    pos: 10,
    neg: 0,
    stockPct: 5,
    spyPct: 0,
    articleCount: 8,
  });
  assert.equal(strong.components.tone, 83);
  assert.equal(strong.components.market, 70);
  assert.equal(strong.components.coverage, 100);
  assert.equal(strong.score, 81);
});

test("uses context-aware AI sentiment when provided (e.g. handles negation)", () => {
  // Keyword matcher alone would treat "no growth" as positive because of "growth"
  const negationArticles = [
    article("ABC", "Analysts see no growth for ABC amid tariff headwinds"),
  ];
  const kwOnly = scoreCandidate("ABC", quote("ABC", 0), negationArticles, 0);
  assert.ok(kwOnly);
  assert.equal(kwOnly.newsTone, "positive");
  assert.equal(kwOnly.scoreBreakdown?.toneMethod, "keywords");

  const withAi = scoreCandidate("ABC", quote("ABC", 0), negationArticles, 0, {
    ticker: "ABC",
    sentimentScore: 28,
    tone: "negative",
    thesis: "Analysts expect no growth amid tariff headwinds.",
    positiveDrivers: [],
    riskDrivers: ["no growth forecast", "tariff headwinds"],
    keyRiskHeadline: "Analysts see no growth for ABC amid tariff headwinds",
  });
  assert.ok(withAi);
  assert.equal(withAi.newsTone, "negative");
  assert.equal(withAi.scoreBreakdown?.toneMethod, "gemini");
  assert.equal(withAi.scoreBreakdown?.toneScore, 28);
  assert.ok(withAi.score < kwOnly.score);
  assert.equal(
    withAi.risks.some((r) => r.includes("tariff headwinds")),
    true,
  );
});
