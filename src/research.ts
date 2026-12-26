import type { StockPick, StockResearchMetrics } from "../server/types.js";

export function formatMarketCap(millions: number | null | undefined): string {
  if (millions === null || millions === undefined || !Number.isFinite(millions)) {
    return "—";
  }
  if (millions >= 1_000_000) {
    return `$${(millions / 1_000_000).toFixed(2)}T`;
  }
  if (millions >= 1_000) {
    return `$${(millions / 1_000).toFixed(1)}B`;
  }
  return `$${Math.round(millions)}M`;
}

export function formatMultiple(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${value.toFixed(1)}x`;
}

export function formatMetricPercent(
  value: number | null | undefined,
  signed = true,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const prefix = signed && value >= 0 ? "+" : "";
  return `${prefix}${value.toFixed(1)}%`;
}

const NOTES_STORAGE_KEY = "marketbrief.notes.v1";

export type SavedThesisNote = {
  text: string;
  updatedAt: string;
};

export function loadThesisNote(ticker: string): SavedThesisNote | null {
  try {
    const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw) as Record<string, SavedThesisNote>;
    return all[ticker.toUpperCase()] ?? null;
  } catch {
    return null;
  }
}

export function saveThesisNote(ticker: string, text: string): SavedThesisNote {
  const entry: SavedThesisNote = {
    text,
    updatedAt: new Date().toISOString(),
  };
  try {
    const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, SavedThesisNote>) : {};
    if (text.trim()) {
      all[ticker.toUpperCase()] = entry;
    } else {
      delete all[ticker.toUpperCase()];
    }
    window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage errors
  }
  return entry;
}

export interface ChecklistItem {
  level: "caution" | "check";
  label: string;
  detail: string;
}

export function buildPreBuyChecklist(
  pick: StockPick | null,
  metrics: StockResearchMetrics | null,
  currentPrice: number | undefined,
): ChecklistItem[] {
  const items: ChecklistItem[] = [];

  if (metrics?.nextEarnings && metrics.nextEarnings.daysAway <= 14) {
    items.push({
      level: "caution",
      label: `Upcoming earnings in ${metrics.nextEarnings.daysAway} day${metrics.nextEarnings.daysAway === 1 ? "" : "s"}`,
      detail: `Scheduled around ${metrics.nextEarnings.date}. Earnings reports often cause sharp overnight swings.`,
    });
  }

  if (metrics?.peTtm !== null && metrics?.peTtm !== undefined && metrics.peTtm > 35) {
    items.push({
      level: "caution",
      label: `Elevated valuation (P/E ${metrics.peTtm.toFixed(1)}x)`,
      detail: "Expectations are high; verify whether revenue growth and margins justify the multiple.",
    });
  }

  if (
    metrics?.debtToEquity !== null &&
    metrics?.debtToEquity !== undefined &&
    metrics.debtToEquity > 2
  ) {
    items.push({
      level: "caution",
      label: `Higher leverage (Debt/Equity ${metrics.debtToEquity.toFixed(1)}x)`,
      detail: "Check interest coverage and free cash flow resilience in higher-rate environments.",
    });
  }

  if (
    metrics?.week52High &&
    currentPrice &&
    currentPrice >= metrics.week52High * 0.95
  ) {
    items.push({
      level: "caution",
      label: "Trading near 52-week high",
      detail: `Within ${(((metrics.week52High - currentPrice) / metrics.week52High) * 100).toFixed(1)}% of its annual peak; consider whether you have a margin of safety.`,
    });
  }

  if (metrics?.ma200 && currentPrice && currentPrice < metrics.ma200) {
    items.push({
      level: "caution",
      label: "Below 200-day moving average",
      detail: `Price sits ${(((metrics.ma200 - currentPrice) / metrics.ma200) * 100).toFixed(1)}% below its 200DMA trend line.`,
    });
  }

  if (pick?.scoreBreakdown && pick.scoreBreakdown.negativeMatches.length > 0) {
    items.push({
      level: "caution",
      label: "Contrary news terms present",
      detail: `Matched negative keywords: ${pick.scoreBreakdown.negativeMatches.slice(0, 4).join(", ")}. Read the linked sources before deciding.`,
    });
  }

  if (pick && pick.articles.length <= 2) {
    items.push({
      level: "caution",
      label: "Thin recent news coverage",
      detail: "Only 1–2 unique headlines matched; verify primary filings or broader analyst context.",
    });
  }

  if (pick && pick.relativeChangePercent < 0) {
    items.push({
      level: "caution",
      label: "Trailing SPY in latest session",
      detail: `Underperformed the broad market benchmark by ${Math.abs(pick.relativeChangePercent).toFixed(1)} pp.`,
    });
  }

  if (
    metrics?.revenueGrowthYoy !== null &&
    metrics?.revenueGrowthYoy !== undefined &&
    metrics.revenueGrowthYoy > 10
  ) {
    items.push({
      level: "check",
      label: `Healthy top-line growth (${formatMetricPercent(metrics.revenueGrowthYoy)} YoY)`,
      detail: "Compare against sector peers to confirm whether growth is durable.",
    });
  }

  if (
    metrics?.netMarginTtm !== null &&
    metrics?.netMarginTtm !== undefined &&
    metrics.netMarginTtm > 15
  ) {
    items.push({
      level: "check",
      label: `Strong profitability (${metrics.netMarginTtm.toFixed(1)}% net margin)`,
      detail: "Higher margins generally offer more cushion during macro slowdowns.",
    });
  }

  if (items.length === 0) {
    items.push({
      level: "check",
      label: "Review core thesis & risk tolerance",
      detail: "Confirm how this business makes money, its main competitors, and how much you're comfortable losing.",
    });
  }

  return items;
}
