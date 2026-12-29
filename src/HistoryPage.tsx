import { useEffect, useMemo, useState } from "react";
import { getCompanyName, getCompanySector } from "../server/company-names.js";
import type { DailyBriefing, StockPick } from "../server/types.js";
import { downloadCsv } from "./exportCsv";
import {
  formatEtDateTime,
  formatPercent,
  formatPrice,
  formatSpread,
  normalizeBriefingPicks,
} from "./format";
import { Icon } from "./icons";

type HistoryView = "daily" | "monthly";

type MonthlyTickerSummary = {
  ticker: string;
  sector: string;
  daysFeatured: number;
  avgScore: number;
  peakScore: number;
  bestRank: number;
  firstDate: string;
  firstPrice: number;
  latestDate: string;
  latestPrice: number;
  priceChangePercent: number;
};

type MonthlyDaySummary = {
  date: string;
  generatedAt: string;
  dataAsOf: string;
  pickCount: number;
  spyChange: number | null;
  topTickers: string[];
};

type MonthlyScorecard = {
  trackedCount: number;
  avgReturnPercent: number | null;
  winRatePercent: number | null;
  winCount: number;
  spyReturnPercent: number | null;
  bestTicker: { ticker: string; returnPercent: number } | null;
  worstTicker: { ticker: string; returnPercent: number } | null;
};

function formatMonthLabel(month: string): string {
  const [year, m] = month.split("-").map(Number);
  if (!year || !m) return month;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, m - 1, 15)));
}

function formatShortIsoDate(dateStr: string): string {
  const [year, month, day] = dateStr.split("-").map(Number);
  if (!year || !month || !day) return dateStr;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function DailySignalChart({
  picks,
  spyChange,
  onOpenTicker,
}: {
  picks: StockPick[];
  spyChange: number | undefined;
  onOpenTicker: (symbol: string) => void;
}) {
  if (picks.length === 0) return null;

  const width = 640;
  const height = 220;
  const pad = { top: 20, right: 28, bottom: 34, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const moves = picks.map((p) => p.changePercent);
  const spy = spyChange ?? 0;
  const minMove = Math.min(-1, spy - 0.5, ...moves) - 0.4;
  const maxMove = Math.max(1, spy + 0.5, ...moves) + 0.4;
  const moveSpan = Math.max(1, maxMove - minMove);

  const scores = picks.map((p) => p.score);
  const minScore = Math.max(0, Math.min(50, ...scores) - 5);
  const maxScore = Math.min(100, Math.max(80, ...scores) + 5);
  const scoreSpan = Math.max(10, maxScore - minScore);

  const xOf = (val: number) => pad.left + ((val - minMove) / moveSpan) * plotW;
  const yOf = (val: number) =>
    pad.top + plotH - ((val - minScore) / scoreSpan) * plotH;

  const spyX = xOf(spy);
  const yTicks = [
    Math.round(minScore),
    Math.round((minScore + maxScore) / 2),
    Math.round(maxScore),
  ];
  const xTicks = [minMove, 0, maxMove].map((v) => Math.round(v * 10) / 10);

  return (
    <div className="history-chart-card">
      <div className="history-chart-head">
        <div>
          <h3>Signal score vs. daily move</h3>
          <span>Click any point to inspect the ticker breakdown</span>
        </div>
        <div className="chart-legend">
          <span>
            <i className="legend-dot legend-up" /> Beats SPY
          </span>
          <span>
            <i className="legend-dot legend-down" /> Trails SPY
          </span>
        </div>
      </div>
      <div className="svg-chart-wrap">
        <svg
          aria-label="Scatter chart of signal score versus daily move"
          className="history-svg-chart"
          role="img"
          viewBox={`0 0 ${width} ${height}`}
        >
          {yTicks.map((tick) => (
            <g key={`y-${tick}`}>
              <line
                stroke="#eef1ed"
                strokeWidth="1"
                x1={pad.left}
                x2={width - pad.right}
                y1={yOf(tick)}
                y2={yOf(tick)}
              />
              <text
                fill="#8a958d"
                fontSize="10"
                textAnchor="end"
                x={pad.left - 7}
                y={yOf(tick) + 3.5}
              >
                {tick}
              </text>
            </g>
          ))}

          <line
            stroke="#c5cec7"
            strokeDasharray="4 3"
            strokeWidth="1.2"
            x1={spyX}
            x2={spyX}
            y1={pad.top}
            y2={height - pad.bottom}
          />
          <text
            fill="#66766c"
            fontSize="9.5"
            fontWeight="700"
            textAnchor="middle"
            x={spyX}
            y={pad.top - 6}
          >
            SPY {formatPercent(spy)}
          </text>

          {xTicks.map((tick, idx) => (
            <text
              fill="#8a958d"
              fontSize="10"
              key={`x-${idx}`}
              textAnchor="middle"
              x={xOf(tick)}
              y={height - pad.bottom + 16}
            >
              {formatPercent(tick)}
            </text>
          ))}
          <text
            fill="#7a887f"
            fontSize="10"
            textAnchor="middle"
            x={pad.left + plotW / 2}
            y={height - 4}
          >
            Daily move (%)
          </text>

          {picks.map((pick) => {
            const cx = xOf(pick.changePercent);
            const cy = yOf(pick.score);
            const beatsSpy = pick.relativeChangePercent >= 0;
            const fill = beatsSpy ? "#2f765d" : "#a85240";
            return (
              <g
                className="chart-point"
                key={pick.ticker}
                onClick={() => onOpenTicker(pick.ticker)}
              >
                <title>
                  {`${pick.ticker}: Score ${pick.score}/100, Move ${formatPercent(pick.changePercent)} (${formatSpread(pick.relativeChangePercent)} vs SPY)`}
                </title>
                <circle
                  cx={cx}
                  cy={cy}
                  fill={fill}
                  fillOpacity="0.88"
                  r="6"
                  stroke="#fff"
                  strokeWidth="1.5"
                />
                <text
                  fill="#26382e"
                  fontSize="9.5"
                  fontWeight="700"
                  textAnchor="middle"
                  x={cx}
                  y={cy - 10}
                >
                  {pick.ticker}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function MonthlyFrequencyChart({
  summary,
  totalDays,
  onOpenTicker,
}: {
  summary: MonthlyTickerSummary[];
  totalDays: number;
  onOpenTicker: (symbol: string) => void;
}) {
  const top = summary.slice(0, 10);
  if (top.length === 0) return null;
  const maxDays = Math.max(1, totalDays, ...top.map((item) => item.daysFeatured));

  return (
    <div className="history-chart-card">
      <div className="history-chart-head">
        <div>
          <h3>Most featured tickers</h3>
          <span>Days in top 10 (out of {totalDays} saved)</span>
        </div>
      </div>
      <div className="hbar-list">
        {top.map((item) => {
          const pct = Math.max(8, Math.round((item.daysFeatured / maxDays) * 100));
          return (
            <button
              className="hbar-row"
              key={item.ticker}
              onClick={() => onOpenTicker(item.ticker)}
              title={`${item.ticker}: ${item.daysFeatured} days, avg score ${item.avgScore}/100`}
              type="button"
            >
              <span className="hbar-ticker">{item.ticker}</span>
              <span className="hbar-track">
                <span
                  className="hbar-fill"
                  style={{ width: `${pct}%` }}
                />
              </span>
              <span className="hbar-val">
                {item.daysFeatured}d · {item.avgScore}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MonthlyCalendarHeatmap({
  month,
  days,
  onSelectDate,
}: {
  month: string;
  days: MonthlyDaySummary[];
  onSelectDate: (date: string) => void;
}) {
  const [year, m] = month.split("-").map(Number);
  if (!year || !m) return null;

  const firstWeekday = new Date(Date.UTC(year, m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const dayMap = new Map(days.map((d) => [d.date, d]));

  const cells: Array<{ day: number | null; date?: string; entry?: MonthlyDaySummary }> = [];
  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push({ day: null });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const date = `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    cells.push({ day: d, date, entry: dayMap.get(date) });
  }

  return (
    <div className="history-chart-card">
      <div className="history-chart-head">
        <div>
          <h3>Briefing calendar</h3>
          <span>{days.length} saved trading day{days.length === 1 ? "" : "s"} in {formatMonthLabel(month)}</span>
        </div>
      </div>
      <div className="cal-weekdays" aria-hidden="true">
        {["S", "M", "T", "W", "T", "F", "S"].map((label, idx) => (
          <span key={idx}>{label}</span>
        ))}
      </div>
      <div className="cal-grid">
        {cells.map((cell, idx) => {
          if (cell.day === null) {
            return <span className="cal-cell cal-empty" key={`empty-${idx}`} />;
          }
          if (cell.entry && cell.date) {
            const intensity =
              cell.entry.pickCount >= 8
                ? "cal-high"
                : cell.entry.pickCount >= 4
                  ? "cal-mid"
                  : "cal-low";
            return (
              <button
                className={`cal-cell cal-saved ${intensity}`}
                key={cell.date}
                onClick={() => onSelectDate(cell.date!)}
                title={`${cell.date}: ${cell.entry.pickCount} ideas`}
                type="button"
              >
                {cell.day}
              </button>
            );
          }
          return (
            <span className="cal-cell cal-none" key={cell.date}>
              {cell.day}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function HistoryPage({
  watchlist: _watchlist,
  onToggleWatchlist: _onToggleWatchlist,
  onOpenTicker,
}: {
  watchlist: string[];
  onToggleWatchlist: (symbol: string) => void;
  onOpenTicker: (symbol: string) => void;
}) {
  const [view, setView] = useState<HistoryView>("daily");
  const [dates, setDates] = useState<string[]>([]);
  const [months, setMonths] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [dayBriefing, setDayBriefing] = useState<DailyBriefing | null>(null);
  const [dayRuns, setDayRuns] = useState<
    Array<{
      slot: "morning" | "midday" | "evening";
      generatedAt: string;
      dataAsOf: string;
      briefing: DailyBriefing;
    }>
  >([]);
  const [selectedSlot, setSelectedSlot] = useState<string>("latest");
  const [monthlySummary, setMonthlySummary] = useState<MonthlyTickerSummary[]>(
    [],
  );
  const [monthlyDays, setMonthlyDays] = useState<MonthlyDaySummary[]>([]);
  const [scorecard, setScorecard] = useState<MonthlyScorecard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadDates() {
      setLoading(true);
      try {
        const res = await fetch("/api/briefings/history?dates=1");
        if (!res.ok) throw new Error("Could not load briefing history.");
        const data = (await res.json()) as {
          dates: string[];
          months: string[];
        };
        if (!active) return;
        setDates(data.dates);
        setMonths(data.months);
        if (data.dates[0]) setSelectedDate(data.dates[0]);
        if (data.months[0]) setSelectedMonth(data.months[0]);
        setError("");
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load history.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadDates();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (view !== "daily" || !selectedDate) return;
    let active = true;
    async function loadDay() {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/briefings/history?date=${encodeURIComponent(selectedDate)}`,
        );
        if (!res.ok) throw new Error("Could not load that day's briefing.");
        const data = (await res.json()) as {
          briefing: DailyBriefing | null;
          runs?: Array<{
            slot: "morning" | "midday" | "evening";
            generatedAt: string;
            dataAsOf: string;
            briefing: DailyBriefing;
          }>;
        };
        if (active) {
          setDayBriefing(data.briefing);
          setDayRuns(data.runs ?? []);
          setSelectedSlot("latest");
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Could not load briefing.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadDay();
    return () => {
      active = false;
    };
  }, [view, selectedDate]);

  useEffect(() => {
    if (view !== "monthly" || !selectedMonth) return;
    let active = true;
    async function loadMonth() {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/briefings/history?month=${encodeURIComponent(selectedMonth)}`,
        );
        if (!res.ok) throw new Error("Could not load monthly summary.");
        const data = (await res.json()) as {
          summary: MonthlyTickerSummary[];
          days: MonthlyDaySummary[];
          scorecard?: MonthlyScorecard | null;
        };
        if (active) {
          setMonthlySummary(data.summary);
          setMonthlyDays(data.days);
          setScorecard(data.scorecard ?? null);
          setError("");
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load monthly summary.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadMonth();
    return () => {
      active = false;
    };
  }, [view, selectedMonth]);

  const activeDayBriefing =
    selectedSlot === "latest"
      ? dayBriefing
      : dayRuns.find((run) => run.slot === selectedSlot)?.briefing ??
        dayBriefing;

  const spyChange = activeDayBriefing?.benchmarks.find(
    (item) => item.symbol === "SPY",
  )?.changePercent;
  const normalizedDayPicks = useMemo(() => {
    if (!activeDayBriefing) return [];
    return normalizeBriefingPicks(activeDayBriefing.picks, spyChange);
  }, [activeDayBriefing, spyChange]);

  const topFeatured = monthlySummary[0];
  const avgPicksPerDay =
    monthlyDays.length > 0
      ? (
          monthlyDays.reduce((sum, day) => sum + day.pickCount, 0) /
          monthlyDays.length
        ).toFixed(1)
      : "—";

  return (
    <div className="page-wrap secondary-page">
      <div className="eyebrow">
        <span className="eyebrow-line" />
        ARCHIVE &amp; CONSISTENCY
      </div>
      <section className="welcome-row">
        <div>
          <h1>Briefing history</h1>
          <p className="welcome-subtitle">
            Browse past daily recommendations or review monthly consistency
            across saved runs.
          </p>
        </div>
        <div className="view-toggle" role="group" aria-label="History view">
          <button
            className={view === "daily" ? "active" : ""}
            onClick={() => setView("daily")}
            type="button"
          >
            Daily
          </button>
          <button
            className={view === "monthly" ? "active" : ""}
            onClick={() => setView("monthly")}
            type="button"
          >
            Monthly
          </button>
        </div>
      </section>

      {error && (
        <p className="form-notice error history-error" role="status">
          {error}
        </p>
      )}

      {dates.length === 0 && !loading ? (
        <div className="history-empty">
          <h3>No archived briefings yet.</h3>
          <p>
            Once daily briefings run, each trading day will appear here for
            daily and monthly review.
          </p>
        </div>
      ) : view === "daily" ? (
        <section className="history-section">
          <div className="history-picker-bar">
            <span className="jump-rail-label">Date:</span>
            <div className="history-date-chips">
              {dates.map((date) => (
                <button
                  className={`filter-pill ${selectedDate === date ? "active" : ""}`}
                  key={date}
                  onClick={() => setSelectedDate(date)}
                  type="button"
                >
                  {formatShortIsoDate(date)}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="history-empty">Loading briefing…</div>
          ) : activeDayBriefing ? (
            <>
              {dayRuns.length > 1 && (
                <div className="history-picker-bar">
                  <span className="jump-rail-label">Run:</span>
                  <div className="history-date-chips">
                    {dayRuns.map((run) => (
                      <button
                        className={`filter-pill ${selectedSlot === run.slot ? "active" : ""}`}
                        key={run.slot}
                        onClick={() => setSelectedSlot(run.slot)}
                        type="button"
                      >
                        {run.slot.charAt(0).toUpperCase() + run.slot.slice(1)} (
                        {formatEtDateTime(run.generatedAt)})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="market-strip history-pulse">
                <div className="market-strip-title">
                  <span className="market-icon" aria-hidden="true">
                    ↗
                  </span>
                  <div>
                    <h2 className="market-strip-heading">
                      {formatShortIsoDate(activeDayBriefing.date)}
                    </h2>
                    <span>
                      {normalizedDayPicks.length} ideas · Data as of{" "}
                      {formatEtDateTime(activeDayBriefing.dataAsOf)}
                    </span>
                  </div>
                </div>
                <div className="market-values">
                  {["SPY", "QQQ", "DIA", "IWM"].map((symbol) => {
                    const bm = activeDayBriefing.benchmarks.find(
                      (item) => item.symbol === symbol,
                    );
                    return (
                      <div key={symbol}>
                        <span>{symbol}</span>
                        <strong
                          className={
                            bm
                              ? bm.changePercent >= 0
                                ? "value-up"
                                : "value-down"
                              : ""
                          }
                        >
                          {bm ? formatPercent(bm.changePercent) : "—"}
                        </strong>
                      </div>
                    );
                  })}
                </div>
                <button
                  className="export-csv-btn"
                  onClick={() => {
                    downloadCsv(
                      `marketbrief-history-${activeDayBriefing.date}${selectedSlot !== "latest" ? `-${selectedSlot}` : ""}.csv`,
                      [
                        "Rank",
                        "Ticker",
                        "Company",
                        "Sector",
                        "Price (USD)",
                        "1D Move (%)",
                        "vs SPY (pp)",
                        "Signal Score",
                        "Top Headline",
                      ],
                      normalizedDayPicks.map((pick) => [
                        pick.rank,
                        pick.ticker,
                        getCompanyName(pick.ticker) ?? "",
                        pick.sector ?? getCompanySector(pick.ticker),
                        Number(pick.price.toFixed(2)),
                        Number(pick.changePercent.toFixed(2)),
                        Number(pick.relativeChangePercent.toFixed(2)),
                        pick.score,
                        pick.articles[0]?.headline ?? "",
                      ]),
                    );
                  }}
                  title="Download this day's briefing as CSV"
                  type="button"
                >
                  <Icon name="download" size={14} />
                  Export CSV
                </button>
              </div>

              <DailySignalChart
                onOpenTicker={onOpenTicker}
                picks={normalizedDayPicks}
                spyChange={spyChange}
              />

              <div className="universe-table-wrap">
                <table className="universe-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Ticker</th>
                      <th>Sector</th>
                      <th>Price</th>
                      <th>1D Move</th>
                      <th>vs SPY</th>
                      <th>Score</th>
                      <th>Top headline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {normalizedDayPicks.map((pick) => {
                      const firstArticle = pick.articles[0];
                      return (
                        <tr key={pick.ticker}>
                          <td>
                            <span className="jump-rank">#{pick.rank}</span>
                          </td>
                          <td>
                            <button
                              className="table-ticker-btn"
                              onClick={() => onOpenTicker(pick.ticker)}
                              type="button"
                            >
                              <strong>{pick.ticker}</strong>
                              <span>
                                {getCompanyName(pick.ticker) ?? pick.ticker}
                              </span>
                            </button>
                          </td>
                          <td>
                            <span className="sector-tag">
                              {pick.sector ?? getCompanySector(pick.ticker)}
                            </span>
                          </td>
                          <td>{formatPrice(pick.price)}</td>
                          <td
                            className={
                              pick.changePercent >= 0
                                ? "value-up"
                                : "value-down"
                            }
                          >
                            {formatPercent(pick.changePercent)}
                          </td>
                          <td
                            className={
                              pick.relativeChangePercent >= 0
                                ? "value-up"
                                : "value-down"
                            }
                          >
                            {formatSpread(pick.relativeChangePercent)}
                          </td>
                          <td>
                            <strong>{pick.score}/100</strong>
                          </td>
                          <td
                            className="history-headline-cell"
                            title={firstArticle ? firstArticle.headline : undefined}
                          >
                            {firstArticle ? (
                              (() => {
                                let safeUrl: string | null = null;
                                try {
                                  const parsed = new URL(firstArticle.url);
                                  if (parsed.protocol === "https:") {
                                    safeUrl = parsed.toString();
                                  }
                                } catch {
                                  safeUrl = null;
                                }
                                return (
                                  <span className="headline-tooltip-wrap">
                                    {safeUrl ? (
                                      <a
                                        className="history-headline-link"
                                        href={safeUrl}
                                        rel="noreferrer"
                                        target="_blank"
                                      >
                                        {firstArticle.headline}
                                      </a>
                                    ) : (
                                      <span className="history-headline-text">
                                        {firstArticle.headline}
                                      </span>
                                    )}
                                    <span
                                      className="headline-tooltip"
                                      role="tooltip"
                                    >
                                      {firstArticle.headline}
                                    </span>
                                  </span>
                                );
                              })()
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="history-empty">
              No briefing found for {selectedDate}.
            </div>
          )}
        </section>
      ) : (
        <section className="history-section">
          <div className="history-picker-bar">
            <span className="jump-rail-label">Month:</span>
            <div className="history-date-chips">
              {months.map((month) => (
                <button
                  className={`filter-pill ${selectedMonth === month ? "active" : ""}`}
                  key={month}
                  onClick={() => setSelectedMonth(month)}
                  type="button"
                >
                  {formatMonthLabel(month)}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="history-empty">Loading monthly summary…</div>
          ) : (
            <>
              <div className="history-kpi-grid">
                <div className="history-kpi-card">
                  <span>Saved trading days</span>
                  <strong>{monthlyDays.length}</strong>
                </div>
                <div className="history-kpi-card">
                  <span>Unique tickers featured</span>
                  <strong>{monthlySummary.length}</strong>
                </div>
                <div className="history-kpi-card">
                  <span>Most featured</span>
                  <strong>
                    {topFeatured
                      ? `${topFeatured.ticker} (${topFeatured.daysFeatured}d)`
                      : "—"}
                  </strong>
                </div>
                <div className="history-kpi-card">
                  <span>Avg picks / day</span>
                  <strong>{avgPicksPerDay}</strong>
                </div>
              </div>

              {scorecard && scorecard.trackedCount > 0 && (
                <div className="scorecard-card" aria-label="Track our picks scorecard">
                  <div className="scorecard-head">
                    <div>
                      <div className="section-kicker">TRACK OUR PICKS</div>
                      <h3>Monthly scorecard</h3>
                    </div>
                    <span className="demo-badge">
                      <span />
                      SINCE FIRST FEATURED
                    </span>
                  </div>
                  <div className="scorecard-grid">
                    <div className="scorecard-metric">
                      <span>Avg pick return ({scorecard.trackedCount} tickers)</span>
                      <strong
                        className={
                          scorecard.avgReturnPercent !== null
                            ? scorecard.avgReturnPercent >= 0
                              ? "value-up"
                              : "value-down"
                            : ""
                        }
                      >
                        {scorecard.avgReturnPercent !== null
                          ? formatPercent(scorecard.avgReturnPercent)
                          : "—"}
                      </strong>
                    </div>
                    <div className="scorecard-metric">
                      <span>SPY (same span)</span>
                      <strong
                        className={
                          scorecard.spyReturnPercent !== null
                            ? scorecard.spyReturnPercent >= 0
                              ? "value-up"
                              : "value-down"
                            : ""
                        }
                      >
                        {scorecard.spyReturnPercent !== null
                          ? formatPercent(scorecard.spyReturnPercent)
                          : "—"}
                      </strong>
                    </div>
                    <div className="scorecard-metric">
                      <span>Win rate</span>
                      <strong>
                        {scorecard.winRatePercent !== null
                          ? `${scorecard.winRatePercent}% (${scorecard.winCount}/${scorecard.trackedCount})`
                          : "—"}
                      </strong>
                    </div>
                    <div className="scorecard-metric">
                      <span>Best / Worst</span>
                      <strong>
                        {scorecard.bestTicker ? (
                          <span className="value-up">
                            {scorecard.bestTicker.ticker}{" "}
                            {formatPercent(scorecard.bestTicker.returnPercent)}
                          </span>
                        ) : (
                          "—"
                        )}
                        {scorecard.worstTicker && (
                          <>
                            {" · "}
                            <span className="value-down">
                              {scorecard.worstTicker.ticker}{" "}
                              {formatPercent(
                                scorecard.worstTicker.returnPercent,
                              )}
                            </span>
                          </>
                        )}
                      </strong>
                    </div>
                  </div>
                  <p className="scorecard-note">
                    Informational tracking of featured picks from their first
                    saved price to their latest saved price this month — not
                    investment advice or a guarantee of future returns.
                  </p>
                </div>
              )}

              <div className="history-charts-grid">
                <MonthlyFrequencyChart
                  onOpenTicker={onOpenTicker}
                  summary={monthlySummary}
                  totalDays={monthlyDays.length}
                />
                <MonthlyCalendarHeatmap
                  days={monthlyDays}
                  month={selectedMonth}
                  onSelectDate={(date) => {
                    setSelectedDate(date);
                    setView("daily");
                  }}
                />
              </div>

              <div className="method-table-card history-card">
                <div className="method-table-head">
                  <div>
                    <div className="section-kicker">
                      {formatMonthLabel(selectedMonth).toUpperCase()}
                    </div>
                    <h2>Most featured stocks</h2>
                  </div>
                  <div className="history-head-right">
                    <span className="demo-badge">
                      <span />
                      INFORMATIONAL ONLY
                    </span>
                    <button
                      className="export-csv-btn"
                      onClick={() => {
                        downloadCsv(
                          `marketbrief-monthly-${selectedMonth}.csv`,
                          [
                            "Ticker",
                            "Company",
                            "Sector",
                            "Days Featured",
                            "Total Saved Days",
                            "Avg Score",
                            "Peak Score",
                            "Best Rank",
                            "First Date",
                            "First Price (USD)",
                            "Latest Date",
                            "Latest Price (USD)",
                            "Change Since First (%)",
                          ],
                          monthlySummary.map((item) => [
                            item.ticker,
                            getCompanyName(item.ticker) ?? "",
                            item.sector,
                            item.daysFeatured,
                            monthlyDays.length,
                            item.avgScore,
                            item.peakScore,
                            item.bestRank,
                            item.firstDate,
                            Number(item.firstPrice.toFixed(2)),
                            item.latestDate,
                            Number(item.latestPrice.toFixed(2)),
                            item.daysFeatured > 1
                              ? Number(item.priceChangePercent.toFixed(2))
                              : "",
                          ]),
                        );
                      }}
                      title="Download monthly summary as CSV"
                      type="button"
                    >
                      <Icon name="download" size={14} />
                      Export CSV
                    </button>
                  </div>
                </div>
                <div className="universe-table-wrap history-table-inner monthly-desktop-table">
                  <table className="universe-table">
                    <thead>
                      <tr>
                        <th>Ticker</th>
                        <th>Sector</th>
                        <th>Days featured</th>
                        <th>Avg score</th>
                        <th>Peak score</th>
                        <th>Best rank</th>
                        <th>First → Latest</th>
                        <th>Since first</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthlySummary.map((item) => (
                        <tr key={item.ticker}>
                          <td>
                            <button
                              className="table-ticker-btn"
                              onClick={() => onOpenTicker(item.ticker)}
                              type="button"
                            >
                              <strong>{item.ticker}</strong>
                              <span>
                                {getCompanyName(item.ticker) ?? item.ticker}
                              </span>
                            </button>
                          </td>
                          <td>
                            <span className="sector-tag">{item.sector}</span>
                          </td>
                          <td>
                            <div className="freq-cell">
                              <strong>
                                {item.daysFeatured}/{monthlyDays.length}
                              </strong>
                              <div className="freq-track">
                                <span
                                  style={{
                                    width: `${monthlyDays.length > 0 ? Math.round((item.daysFeatured / monthlyDays.length) * 100) : 0}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </td>
                          <td>{item.avgScore}/100</td>
                          <td>{item.peakScore}/100</td>
                          <td>#{item.bestRank}</td>
                          <td>
                            {item.daysFeatured > 1
                              ? `${formatPrice(item.firstPrice)} → ${formatPrice(item.latestPrice)}`
                              : formatPrice(item.latestPrice)}
                          </td>
                          <td
                            className={
                              item.daysFeatured > 1
                                ? item.priceChangePercent >= 0
                                  ? "value-up"
                                  : "value-down"
                                : ""
                            }
                          >
                            {item.daysFeatured > 1
                              ? formatPercent(item.priceChangePercent)
                              : "1st day"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="monthly-mobile-list" aria-label="Most featured stocks">
                  {monthlySummary.map((item) => {
                    const pct =
                      monthlyDays.length > 0
                        ? Math.round(
                            (item.daysFeatured / monthlyDays.length) * 100,
                          )
                        : 0;
                    return (
                      <button
                        className="monthly-mobile-card"
                        key={`m-${item.ticker}`}
                        onClick={() => onOpenTicker(item.ticker)}
                        type="button"
                      >
                        <div className="monthly-m-top">
                          <div className="monthly-m-id">
                            <strong>{item.ticker}</strong>
                            <span className="sector-tag">{item.sector}</span>
                            <span className="monthly-m-name">
                              {getCompanyName(item.ticker) ?? item.ticker}
                            </span>
                          </div>
                          {item.daysFeatured > 1 ? (
                            <span
                              className={`monthly-m-pct ${item.priceChangePercent >= 0 ? "value-up" : "value-down"}`}
                            >
                              {formatPercent(item.priceChangePercent)}
                            </span>
                          ) : (
                            <span className="monthly-m-first">1st day</span>
                          )}
                        </div>

                        <div className="monthly-m-freq">
                          <span>
                            Featured{" "}
                            <strong>
                              {item.daysFeatured}/{monthlyDays.length} days
                            </strong>
                          </span>
                          <div className="freq-track">
                            <span style={{ width: `${pct}%` }} />
                          </div>
                        </div>

                        <div className="monthly-m-stats">
                          <div>
                            <span>Avg</span>
                            <strong>{item.avgScore}/100</strong>
                          </div>
                          <div>
                            <span>Peak</span>
                            <strong>{item.peakScore}/100</strong>
                          </div>
                          <div>
                            <span>Best</span>
                            <strong>#{item.bestRank}</strong>
                          </div>
                        </div>

                        <div className="monthly-m-price">
                          <span>Price</span>
                          <strong>
                            {item.daysFeatured > 1
                              ? `${formatPrice(item.firstPrice)} → ${formatPrice(item.latestPrice)}`
                              : formatPrice(item.latestPrice)}
                          </strong>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="method-table-card history-card">
                <div className="section-kicker">SAVED SNAPSHOTS</div>
                <h2 className="history-subhead">Daily archive</h2>
                <div className="history-days-grid">
                  {monthlyDays.map((day) => (
                    <button
                      className="history-day-tile"
                      key={day.date}
                      onClick={() => {
                        setSelectedDate(day.date);
                        setView("daily");
                      }}
                      type="button"
                    >
                      <div className="history-day-top">
                        <strong>{formatShortIsoDate(day.date)}</strong>
                        {day.spyChange !== null && (
                          <span
                            className={
                              day.spyChange >= 0 ? "value-up" : "value-down"
                            }
                          >
                            SPY {formatPercent(day.spyChange)}
                          </span>
                        )}
                      </div>
                      <span className="history-day-meta">
                        {day.pickCount} ideas · Top: {day.topTickers.join(", ")}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

