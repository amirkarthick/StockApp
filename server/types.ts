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

export interface ScoreBreakdown {
  toneScore: number;
  marketScore: number;
  coverageScore: number;
  positiveMatches: string[];
  negativeMatches: string[];
  articleCount: number;
}

export interface StockPick {
  rank: number;
  ticker: string;
  sector?: string;
  price: number;
  previousClose?: number;
  priceAsOf: string;
  score: number;
  scoreLabel: string;
  scoreBreakdown?: ScoreBreakdown;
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

export interface CandidateSummary {
  ticker: string;
  sector: string;
  price: number;
  previousClose?: number;
  changePercent: number;
  relativeChangePercent: number;
  score: number;
  newsTone: StockPick["newsTone"];
  articleCount: number;
  status: "picked" | "below-threshold" | "outside-top-10";
}

export interface DailyBriefing {
  date: string;
  generatedAt: string;
  dataAsOf: string;
  sourceCoverage: string;
  marketSummary: string;
  benchmarks: Benchmark[];
  picks: StockPick[];
  candidates?: CandidateSummary[];
  warnings: string[];
}
