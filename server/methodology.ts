export const SCORE_THRESHOLD = 55;
export const MAX_NEWS_AGE_HOURS = 72;
export const MAX_SHORTLIST_SIZE = 10;
export const MAX_CANDIDATE_POOL = 15;

export const SCORING_WEIGHTS = {
  tone: 0.5,
  market: 0.35,
  coverage: 0.15,
} as const;

export const POSITIVE_TERMS = [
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
] as const;

export const NEGATIVE_TERMS = [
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
] as const;

export interface ScoringFactor {
  id: "tone" | "market" | "coverage";
  label: string;
  weightPercent: number;
  formula: string;
  range: string;
  description: string;
}

export function clampScore(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function computeSignalScore(input: {
  pos: number;
  neg: number;
  stockPct: number;
  spyPct: number;
  articleCount: number;
}) {
  const { pos, neg, stockPct, spyPct, articleCount } = input;

  // Smoothed tone: avoids NaN when pos + neg === 0 and dampens single-keyword spikes
  const tone = clampScore(50 + ((pos - neg) / (pos + neg + 2)) * 40, 10, 90);

  // Relative daily momentum vs SPY (±12.5 pp saturates at 0/100)
  const market = clampScore(50 + (stockPct - spyPct) * 4, 0, 100);

  // Direct headline coverage (0 articles = 0, ~7–8 articles ≈ 100)
  const coverage = clampScore(articleCount * 14, 0, 100);

  const score = Math.round(
    tone * SCORING_WEIGHTS.tone +
      market * SCORING_WEIGHTS.market +
      coverage * SCORING_WEIGHTS.coverage,
  );

  return {
    score,
    tone,
    market,
    coverage,
    components: {
      tone: Math.round(tone),
      market: Math.round(market),
      coverage: Math.round(coverage),
    },
  };
}

export const SCORING_FACTORS: ScoringFactor[] = [
  {
    id: "tone",
    label: "Headline tone",
    weightPercent: Math.round(SCORING_WEIGHTS.tone * 100),
    formula: "clamp(50 + ((pos − neg) / (pos + neg + 2)) × 40, 10, 90)",
    range: "10–90 (50 neutral)",
    description:
      "Primary: AI Model reads matched headlines and summaries in context (10–90). Fallback if unavailable: smoothed keyword balance formula above (+2 denominator prevents single-keyword spikes).",
  },
  {
    id: "market",
    label: "Relative move vs SPY",
    weightPercent: Math.round(SCORING_WEIGHTS.market * 100),
    formula: "clamp(50 + (stock% − SPY%) × 4, 0, 100)",
    range: "0–100",
    description:
      "Daily price move relative to the S&P 500 ETF (SPY). Each percentage point of outperformance adds 4 points (±12.5 pp saturates at 0/100).",
  },
  {
    id: "coverage",
    label: "Headline coverage",
    weightPercent: Math.round(SCORING_WEIGHTS.coverage * 100),
    formula: "clamp(articleCount × 14, 0, 100)",
    range: "0–100",
    description:
      "Direct recent headline coverage (0 articles = 0, saturating around 7–8 matched articles).",
  },
];

export function formatScheduleLabel(cron: string, timeZone: string): string {
  const tzLabel =
    timeZone === "America/New_York"
      ? "ET"
      : timeZone === "America/Chicago"
        ? "CT"
        : timeZone === "America/Denver"
          ? "MT"
          : timeZone === "America/Los_Angeles"
            ? "PT"
            : timeZone;

  const trimmed = cron.trim();
  const match = /^(\d{1,2})\s+([\d,]+)\s+\*\s+\*\s+1-5$/.exec(trimmed);
  if (match) {
    const minute = Number(match[1]);
    const hours = match[2]
      .split(",")
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value >= 0 && value <= 23);
    if (hours.length > 0 && minute >= 0 && minute <= 59) {
      const formattedTimes = hours.map((hour) => {
        const period = hour >= 12 ? "PM" : "AM";
        const hour12 = hour % 12 === 0 ? 12 : hour % 12;
        return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
      });
      if (formattedTimes.length === 1) {
        return `Weekdays at ${formattedTimes[0]} ${tzLabel}`;
      }
      if (formattedTimes.length === 2) {
        return `Weekdays at ${formattedTimes[0]} and ${formattedTimes[1]} ${tzLabel}`;
      }
      return `Weekdays at ${formattedTimes.slice(0, -1).join(", ")}, and ${formattedTimes.at(-1)} ${tzLabel}`;
    }
  }

  if (trimmed === "0 8 * * 1-5") {
    return `Weekdays at 8:00 AM ${tzLabel}`;
  }
  return `Scheduled (${tzLabel})`;
}

export function roundOneDecimal(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function computeRoundedSpread(
  changePercent: number,
  benchmarkChangePercent: number,
): number {
  return roundOneDecimal(
    roundOneDecimal(changePercent) - roundOneDecimal(benchmarkChangePercent),
  );
}
