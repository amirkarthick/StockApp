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
  toneMethod?: "gemini" | "keywords";
}

export interface StockPick {
  rank: number;
  ticker: string;
  sector?: string;
  sectorEtf?: string;
  sectorEtfChangePercent?: number;
  relativeToSectorPercent?: number;
  thesis?: string;
  price: number;
  previousClose?: number;
  priceAsOf: string;
  score: number;
  scoreLabel: string;
  scoreBreakdown?: ScoreBreakdown;
  changePercent: number;
  relativeChangePercent: number;
  sparkline?: number[];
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

export interface EarningsQuarter {
  period: string;
  quarter: number | null;
  year: number | null;
  actual: number | null;
  estimate: number | null;
  surprisePercent: number | null;
}

export interface UpcomingEarnings {
  date: string;
  daysAway: number;
  hour: string | null;
  epsEstimate: number | null;
}

export interface AnalystConsensus {
  period: string;
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
}

export interface SecFiling {
  form: string;
  label: string;
  filingDate: string;
  reportDate: string | null;
  description: string;
  url: string;
}

export interface StockResearchMetrics {
  symbol: string;
  fetchedAt: string;
  price?: number | null;
  changePercent?: number | null;
  previousClose?: number | null;
  priceAsOf?: string | null;
  sparkline?: number[];
  marketCapMillions: number | null;
  peTtm: number | null;
  forwardPe: number | null;
  psTtm: number | null;
  dividendYield: number | null;
  revenueGrowthYoy: number | null;
  netMarginTtm: number | null;
  roeTtm: number | null;
  debtToEquity: number | null;
  beta: number | null;
  week52High: number | null;
  week52Low: number | null;
  ma50: number | null;
  ma200: number | null;
  return5d: number | null;
  return13w: number | null;
  return26w: number | null;
  returnYtd: number | null;
  return52w: number | null;
  earningsHistory: EarningsQuarter[];
  nextEarnings: UpcomingEarnings | null;
  analystConsensus?: AnalystConsensus | null;
  secFilings?: SecFiling[];
}
