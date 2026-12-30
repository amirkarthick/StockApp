import { useEffect, useState } from "react";
import { getCompanyName, getCompanySector } from "../server/company-names.js";
import type { StockPick, StockResearchMetrics } from "../server/types.js";
import { formatPercent, formatPrice, formatSpread } from "./format";
import {
  buildPreBuyChecklist,
  formatMarketCap,
  formatMetricPercent,
  formatMultiple,
  loadThesisNote,
  saveThesisNote,
} from "./research";

export function ResearchMetricsPanel({
  metrics,
  loading,
  error,
  currentPrice,
}: {
  metrics: StockResearchMetrics | null;
  loading: boolean;
  error: string;
  currentPrice: number | undefined;
}) {
  if (loading) {
    return (
      <section className="drawer-section" aria-busy="true" aria-label="Loading fundamentals">
        <h3>Fundamentals &amp; price context</h3>
        <div className="skeleton skeleton-bar" />
        <div className="skeleton-grid">
          <div className="skeleton skeleton-tile" />
          <div className="skeleton skeleton-tile" />
          <div className="skeleton skeleton-tile" />
          <div className="skeleton skeleton-tile" />
          <div className="skeleton skeleton-tile" />
          <div className="skeleton skeleton-tile" />
        </div>
      </section>
    );
  }

  if (error || !metrics) {
    return (
      <section className="drawer-section">
        <h3>Fundamentals &amp; price context</h3>
        <p className="drawer-muted">
          {error || "Fundamentals are currently unavailable for this ticker."}
        </p>
      </section>
    );
  }

  const low = metrics.week52Low;
  const high = metrics.week52High;
  const rangePct =
    low !== null && high !== null && high > low && currentPrice !== undefined
      ? Math.max(0, Math.min(100, ((currentPrice - low) / (high - low)) * 100))
      : null;

  const pctFromHigh =
    high !== null && high > 0 && currentPrice !== undefined
      ? ((currentPrice - high) / high) * 100
      : null;

  const returns = [
    { label: "5D", value: metrics.return5d },
    { label: "3M", value: metrics.return13w },
    { label: "6M", value: metrics.return26w },
    { label: "YTD", value: metrics.returnYtd },
    { label: "1Y", value: metrics.return52w },
  ].filter((item) => item.value !== null);

  return (
    <>
      {(rangePct !== null || returns.length > 0 || metrics.ma50 !== null || metrics.ma200 !== null) && (
        <section className="drawer-section">
          <h3>Price context beyond 1 day</h3>

          {rangePct !== null && low !== null && high !== null && (
            <div className="range-card">
              <div className="range-meta">
                <span>52-week range</span>
                {pctFromHigh !== null && (
                  <span>
                    {pctFromHigh >= -0.5
                      ? "At 52W high"
                      : `${pctFromHigh.toFixed(1)}% from high`}
                  </span>
                )}
              </div>
              <div className="range-track">
                <span className="range-marker" style={{ left: `${rangePct}%` }} />
              </div>
              <div className="range-bounds">
                <span>{formatPrice(low)}</span>
                <span>{formatPrice(high)}</span>
              </div>
            </div>
          )}

          {returns.length > 0 && (
            <div className="returns-strip">
              {returns.map((item) => (
                <div className="return-chip" key={item.label}>
                  <span>{item.label}</span>
                  <strong
                    className={
                      (item.value ?? 0) >= 0 ? "value-up" : "value-down"
                    }
                  >
                    {formatMetricPercent(item.value)}
                  </strong>
                </div>
              ))}
            </div>
          )}

          {(metrics.ma50 !== null || metrics.ma200 !== null) &&
            currentPrice !== undefined && (
              <div className="ma-badges">
                {metrics.ma50 !== null && (
                  <span
                    className={`ma-pill ${currentPrice >= metrics.ma50 ? "ma-above" : "ma-below"}`}
                  >
                    {currentPrice >= metrics.ma50 ? "Above" : "Below"} 50DMA (
                    {formatPrice(metrics.ma50)})
                  </span>
                )}
                {metrics.ma200 !== null && (
                  <span
                    className={`ma-pill ${currentPrice >= metrics.ma200 ? "ma-above" : "ma-below"}`}
                  >
                    {currentPrice >= metrics.ma200 ? "Above" : "Below"} 200DMA (
                    {formatPrice(metrics.ma200)})
                  </span>
                )}
              </div>
            )}
        </section>
      )}

      <section className="drawer-section">
        <h3>Fundamentals snapshot</h3>
        <div className="metrics-grid">
          <MetricCell label="Market cap" value={formatMarketCap(metrics.marketCapMillions)} />
          <MetricCell label="P/E (TTM)" value={formatMultiple(metrics.peTtm)} />
          <MetricCell label="Forward P/E" value={formatMultiple(metrics.forwardPe)} />
          <MetricCell label="P/S (TTM)" value={formatMultiple(metrics.psTtm)} />
          <MetricCell label="Div. yield" value={formatMetricPercent(metrics.dividendYield, false)} />
          <MetricCell label="Beta" value={metrics.beta !== null ? metrics.beta.toFixed(2) : "—"} />
          <MetricCell label="Rev. growth YoY" value={formatMetricPercent(metrics.revenueGrowthYoy)} />
          <MetricCell label="Net margin" value={formatMetricPercent(metrics.netMarginTtm, false)} />
          <MetricCell label="ROE (TTM)" value={formatMetricPercent(metrics.roeTtm, false)} />
          <MetricCell
            label="Debt / Equity"
            value={metrics.debtToEquity !== null ? `${metrics.debtToEquity.toFixed(2)}x` : "—"}
          />
        </div>
      </section>

      <section className="drawer-section">
        <div className="drawer-section-head">
          <h3>Catalysts &amp; earnings</h3>
          {metrics.nextEarnings && (
            <span
              className={`earnings-badge ${metrics.nextEarnings.daysAway <= 14 ? "soon" : ""}`}
            >
              Earnings in {metrics.nextEarnings.daysAway}d ·{" "}
              {metrics.nextEarnings.date.slice(5)}
              {metrics.nextEarnings.hour
                ? ` (${metrics.nextEarnings.hour.toUpperCase()})`
                : ""}
            </span>
          )}
        </div>

        {metrics.earningsHistory.length > 0 ? (
          <div className="eps-grid">
            {metrics.earningsHistory.map((q) => {
              const isBeat = (q.surprisePercent ?? 0) >= 0;
              return (
                <div className="eps-card" key={q.period}>
                  <span className="eps-q">
                    {q.quarter ? `Q${q.quarter}` : q.period.slice(5)}
                  </span>
                  <strong className={isBeat ? "value-up" : "value-down"}>
                    {q.surprisePercent !== null
                      ? formatMetricPercent(q.surprisePercent)
                      : "—"}
                  </strong>
                  <span className="eps-detail">
                    {q.actual !== null ? `$${q.actual.toFixed(2)}` : "—"} vs{" "}
                    {q.estimate !== null ? `$${q.estimate.toFixed(2)}` : "—"}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="drawer-muted">
            No recent quarterly EPS surprise data returned for this ticker.
          </p>
        )}
      </section>

      {metrics.analystConsensus && (() => {
        const c = metrics.analystConsensus;
        const buyTotal = c.strongBuy + c.buy;
        const sellTotal = c.sell + c.strongSell;
        const total = buyTotal + c.hold + sellTotal;
        if (total === 0) return null;
        const buyPct = Math.round((buyTotal / total) * 100);
        const holdPct = Math.round((c.hold / total) * 100);
        const sellPct = Math.max(0, 100 - buyPct - holdPct);
        return (
          <section className="drawer-section">
            <div className="drawer-section-head">
              <h3>Analyst consensus</h3>
              <span className="drawer-muted">
                {total} analysts{c.period ? ` · ${c.period.slice(0, 7)}` : ""}
              </span>
            </div>
            <div className="consensus-bar" role="img" aria-label={`Buy ${buyTotal}, Hold ${c.hold}, Sell ${sellTotal}`}>
              {buyPct > 0 && (
                <span className="con-buy" style={{ width: `${buyPct}%` }} />
              )}
              {holdPct > 0 && (
                <span className="con-hold" style={{ width: `${holdPct}%` }} />
              )}
              {sellPct > 0 && (
                <span className="con-sell" style={{ width: `${sellPct}%` }} />
              )}
            </div>
            <div className="consensus-legend">
              <span>
                <i className="con-dot-buy" /> Buy <strong>{buyTotal}</strong> ({buyPct}%)
              </span>
              <span>
                <i className="con-dot-hold" /> Hold <strong>{c.hold}</strong> ({holdPct}%)
              </span>
              <span>
                <i className="con-dot-sell" /> Sell <strong>{sellTotal}</strong> ({sellPct}%)
              </span>
            </div>
          </section>
        );
      })()}

      {metrics.secFilings && metrics.secFilings.length > 0 && (
        <section className="drawer-section">
          <div className="drawer-section-head">
            <h3>Official SEC filings</h3>
            <span className="drawer-muted">EDGAR · Direct links</span>
          </div>
          <div className="sec-filings-list">
            {metrics.secFilings.map((filing, idx) => (
              <a
                className="sec-filing-row"
                href={filing.url}
                key={`${filing.form}-${filing.filingDate}-${idx}`}
                rel="noreferrer"
                target="_blank"
              >
                <span className={`sec-form-badge sec-form-${filing.form.toLowerCase().replace(/[^a-z0-9]/g, "")}`}>
                  {filing.form}
                </span>
                <span className="sec-filing-copy">
                  <strong>{filing.label}</strong>
                  <span>{filing.description}</span>
                </span>
                <span className="sec-filing-date">{filing.filingDate}</span>
              </a>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function MetricCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric-cell">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function DecisionToolsPanel({
  ticker,
  pick,
  metrics,
  currentPrice,
}: {
  ticker: string;
  pick: StockPick | null;
  metrics: StockResearchMetrics | null;
  currentPrice: number | undefined;
}) {
  const [noteText, setNoteText] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [portfolioSize, setPortfolioSize] = useState("10000");
  const [allocationPct, setAllocationPct] = useState("5");
  const [drawdownPct, setDrawdownPct] = useState("15");

  useEffect(() => {
    const existing = loadThesisNote(ticker);
    setNoteText(existing?.text ?? "");
    setSavedAt(existing?.updatedAt ?? null);
  }, [ticker]);

  function handleSaveNote() {
    const saved = saveThesisNote(ticker, noteText);
    setSavedAt(noteText.trim() ? saved.updatedAt : null);
  }

  const checklist = buildPreBuyChecklist(pick, metrics, currentPrice);

  const pSize = Math.max(0, Number(portfolioSize) || 0);
  const alloc = Math.max(0, Math.min(100, Number(allocationPct) || 0));
  const stopPct = Math.max(0, Math.min(100, Number(drawdownPct) || 0));
  const investAmount = pSize * (alloc / 100);
  const estShares =
    currentPrice && currentPrice > 0 ? investAmount / currentPrice : null;
  const maxLossDollars = investAmount * (stopPct / 100);
  const portfolioImpactPct = pSize > 0 ? (maxLossDollars / pSize) * 100 : 0;

  return (
    <>
      <section className="drawer-section">
        <h3>Pre-buy checklist &amp; flags</h3>
        <div className="checklist-list">
          {checklist.map((item, idx) => (
            <div
              className={`checklist-item checklist-${item.level}`}
              key={`${item.label}-${idx}`}
            >
              <strong>
                {item.level === "caution" ? "⚠ " : "✓ "}
                {item.label}
              </strong>
              <span>{item.detail}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="drawer-section">
        <div className="drawer-section-head">
          <h3>Personal thesis notes</h3>
          {savedAt && <span className="saved-indicator">Saved locally</span>}
        </div>
        <textarea
          className="thesis-textarea"
          onBlur={handleSaveNote}
          onChange={(event) => setNoteText(event.target.value)}
          placeholder={`Why am I researching ${ticker}? What would make me change my mind?`}
          rows={3}
          value={noteText}
        />
        <div className="thesis-actions">
          <span className="drawer-muted">Stored privately in this browser.</span>
          <button
            className="card-inline-action"
            onClick={handleSaveNote}
            type="button"
          >
            Save note
          </button>
        </div>
      </section>

      <section className="drawer-section">
        <h3>Position sizing helper</h3>
        <p className="drawer-muted">
          Educational calculator only — not a recommendation.
        </p>
        <div className="sizing-inputs">
          <label>
            Portfolio ($)
            <input
              min="0"
              onChange={(e) => setPortfolioSize(e.target.value)}
              type="number"
              value={portfolioSize}
            />
          </label>
          <label>
            Position (%)
            <input
              max="100"
              min="0"
              onChange={(e) => setAllocationPct(e.target.value)}
              type="number"
              value={allocationPct}
            />
          </label>
          <label>
            If down (%)
            <input
              max="100"
              min="0"
              onChange={(e) => setDrawdownPct(e.target.value)}
              type="number"
              value={drawdownPct}
            />
          </label>
        </div>
        <div className="sizing-outputs">
          <div>
            <span>Amount</span>
            <strong>{formatPrice(investAmount)}</strong>
          </div>
          <div>
            <span>Est. shares</span>
            <strong>
              {estShares !== null ? estShares.toFixed(2) : "—"}
            </strong>
          </div>
          <div>
            <span>−{stopPct}% impact</span>
            <strong className="value-down">
              −{formatPrice(maxLossDollars)} ({portfolioImpactPct.toFixed(2)}%)
            </strong>
          </div>
        </div>
      </section>
    </>
  );
}

export function CompareModal({
  tickers,
  picks,
  onClose,
  onRemove,
  onOpenTicker,
}: {
  tickers: string[];
  picks: StockPick[];
  onClose: () => void;
  onRemove: (symbol: string) => void;
  onOpenTicker: (symbol: string) => void;
}) {
  const [metricsMap, setMetricsMap] = useState<
    Record<string, StockResearchMetrics | null>
  >({});
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  async function handleCopyShareLink() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("ticker");
      url.searchParams.set("compare", tickers.join(","));
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function loadAll() {
      setLoading(true);
      const entries = await Promise.all(
        tickers.map(async (symbol) => {
          try {
            const res = await fetch(
              `/api/stocks/metrics?symbol=${encodeURIComponent(symbol)}`,
            );
            if (!res.ok) return [symbol, null] as const;
            const data = (await res.json()) as { metrics?: StockResearchMetrics };
            return [symbol, data.metrics ?? null] as const;
          } catch {
            return [symbol, null] as const;
          }
        }),
      );
      if (active) {
        setMetricsMap(Object.fromEntries(entries));
        setLoading(false);
      }
    }
    void loadAll();
    return () => {
      active = false;
    };
  }, [tickers]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const rows: Array<{
    label: string;
    render: (symbol: string) => string;
  }> = [
    {
      label: "Sector",
      render: (s) =>
        picks.find((p) => p.ticker === s)?.sector ?? getCompanySector(s),
    },
    {
      label: "Signal score",
      render: (s) => {
        const p = picks.find((i) => i.ticker === s);
        return p ? `${p.score}/100 (#${p.rank})` : "—";
      },
    },
    {
      label: "Price",
      render: (s) => {
        const p = picks.find((i) => i.ticker === s);
        return p ? formatPrice(p.price) : "—";
      },
    },
    {
      label: "1D move",
      render: (s) => {
        const p = picks.find((i) => i.ticker === s);
        return p ? formatPercent(p.changePercent) : "—";
      },
    },
    {
      label: "vs SPY",
      render: (s) => {
        const p = picks.find((i) => i.ticker === s);
        return p ? formatSpread(p.relativeChangePercent) : "—";
      },
    },
    {
      label: "Market cap",
      render: (s) => formatMarketCap(metricsMap[s]?.marketCapMillions),
    },
    {
      label: "P/E (TTM)",
      render: (s) => formatMultiple(metricsMap[s]?.peTtm),
    },
    {
      label: "Forward P/E",
      render: (s) => formatMultiple(metricsMap[s]?.forwardPe),
    },
    {
      label: "Rev. growth YoY",
      render: (s) => formatMetricPercent(metricsMap[s]?.revenueGrowthYoy),
    },
    {
      label: "Net margin",
      render: (s) => formatMetricPercent(metricsMap[s]?.netMarginTtm, false),
    },
    {
      label: "ROE (TTM)",
      render: (s) => formatMetricPercent(metricsMap[s]?.roeTtm, false),
    },
    {
      label: "Debt / Equity",
      render: (s) => {
        const v = metricsMap[s]?.debtToEquity;
        return v !== null && v !== undefined ? `${v.toFixed(2)}x` : "—";
      },
    },
    {
      label: "Div. yield",
      render: (s) => formatMetricPercent(metricsMap[s]?.dividendYield, false),
    },
    {
      label: "Beta",
      render: (s) => {
        const v = metricsMap[s]?.beta;
        return v !== null && v !== undefined ? v.toFixed(2) : "—";
      },
    },
    {
      label: "1Y return",
      render: (s) => formatMetricPercent(metricsMap[s]?.return52w),
    },
    {
      label: "Next earnings",
      render: (s) => {
        const e = metricsMap[s]?.nextEarnings;
        return e ? `${e.date} (${e.daysAway}d)` : "—";
      },
    },
  ];

  return (
    <div
      className="compare-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        aria-label="Compare selected stocks"
        className="compare-modal"
        role="dialog"
      >
        <div className="compare-header">
          <div>
            <div className="drawer-kicker">SIDE-BY-SIDE RESEARCH</div>
            <h2>Compare stocks ({tickers.length})</h2>
          </div>
          <div className="compare-header-actions">
            <button
              className="export-csv-btn"
              onClick={() => void handleCopyShareLink()}
              type="button"
            >
              {copied ? "Copied ✓" : "Copy share link"}
            </button>
            <button
              aria-label="Close comparison"
              className="drawer-close-btn"
              onClick={onClose}
              type="button"
            >
              ✕
            </button>
          </div>
        </div>
        {loading && (
          <p className="drawer-muted compare-loading">
            Fetching fundamentals &amp; earnings…
          </p>
        )}
        <div className="universe-table-wrap">
          <table className="universe-table compare-table">
            <thead>
              <tr>
                <th>Metric</th>
                {tickers.map((symbol) => (
                  <th key={symbol}>
                    <div className="compare-col-head">
                      <button
                        className="ticker-title-btn"
                        onClick={() => {
                          onClose();
                          onOpenTicker(symbol);
                        }}
                        type="button"
                      >
                        {symbol}
                      </button>
                      <span className="compare-company">
                        {getCompanyName(symbol) ?? ""}
                      </span>
                      <button
                        className="compare-remove-btn"
                        onClick={() => onRemove(symbol)}
                        type="button"
                      >
                        Remove
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <td className="compare-label-cell">{row.label}</td>
                  {tickers.map((symbol) => (
                    <td key={`${row.label}-${symbol}`}>
                      {row.render(symbol)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
