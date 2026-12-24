import assert from "node:assert/strict";
import test from "node:test";
import { rankCandidates, scoreCandidate } from "./analysis.js";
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

function article(ticker: string, headline: string): MarketNews {
  return {
    headline,
    summary: "",
    source: "Example News",
    url: "https://example.com/story",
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
      [article("ABC", "Growth")],
    ),
    null,
  );
});

test("combines news and market signals and attaches evidence-backed reasons", () => {
  const pick = scoreCandidate("ABC", quote("ABC", 6), [
    article("ABC", "Company reports record growth"),
    article("ABC", "Analysts upgrade strong outlook"),
  ]);

  assert.ok(pick);
  assert.equal(pick.newsTone, "positive");
  assert.equal(pick.articles.length, 2);
  assert.equal(pick.reasons.length, 3);
  assert.ok(pick.score >= 0 && pick.score <= 100);
});

test("ranks highest-scoring candidates and caps the result count", () => {
  const picks = rankCandidates(
    [
      {
        ticker: "AAA",
        quote: quote("AAA", -12),
        articles: [article("AAA", "Company misses estimates, reports losses")],
      },
      {
        ticker: "BBB",
        quote: quote("BBB", 8),
        articles: [article("BBB", "Company beats estimates with record growth")],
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
        article("RISK", "Company misses estimates after regulatory probe"),
      ],
    },
  ]);

  assert.deepEqual(picks, []);
});

test("scores momentum relative to the broad-market benchmark", () => {
  const marketNews = [article("ABC", "Company reports record growth")];
  const withFlatMarket = scoreCandidate("ABC", quote("ABC", 6), marketNews, 0);
  const withRisingMarket = scoreCandidate("ABC", quote("ABC", 6), marketNews, 10);

  assert.ok(withFlatMarket);
  assert.ok(withRisingMarket);
  assert.ok(withFlatMarket.score > withRisingMarket.score);
  assert.match(withRisingMarket.reasons[1] ?? "", /versus SPY at \+10\.0%/);
});
