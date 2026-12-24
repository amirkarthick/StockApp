export interface MarketNews {
  headline: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: string;
  related: string[];
}

export interface MarketQuote {
  symbol: string;
  price: number;
  changePercent: number;
  previousClose: number;
  asOf: string;
}

export interface Benchmark {
  symbol: string;
  close: number;
  changePercent: number;
  asOf: string;
}

export interface StockPick {
  rank: number;
  ticker: string;
  price: number;
  priceAsOf: string;
  score: number;
  scoreLabel: string;
  changePercent: number;
  relativeChangePercent: number;
  newsTone: "positive" | "mixed" | "negative" | "neutral";
  reasons: string[];
  risks: string[];
  articles: Array<{
    headline: string;
    source: string;
    url: string;
    publishedAt: string;
  }>;
}

export interface DailyBriefing {
  date: string;
  generatedAt: string;
  dataAsOf: string;
  sourceCoverage: string;
  marketSummary: string;
  benchmarks: Benchmark[];
  picks: StockPick[];
  warnings: string[];
}
