import { getCompanyName, getCompanySector } from "../server/company-names.js";
import type { StockPick } from "../server/types.js";
import {
  extractDomain,
  formatEtDateTime,
  formatPercent,
  formatPrice,
  formatSpread,
} from "./format";
import { Icon, MoveSparkline } from "./icons";

export function StockPickCard({
  pick,
  previousPick,
  comparisonLabel,
  expanded,
  isWatched: _isWatched,
  isCompared,
  onToggleExpand,
  onToggleWatchlist: _onToggleWatchlist,
  onToggleCompare,
  onOpenDetail,
}: {
  pick: StockPick;
  previousPick?: { ticker: string; rank: number; score: number } | null;
  comparisonLabel?: string | null;
  expanded: boolean;
  isWatched: boolean;
  isCompared: boolean;
  onToggleExpand: () => void;
  onToggleWatchlist: () => void;
  onToggleCompare: () => void;
  onOpenDetail: () => void;
}) {
  const companyName = getCompanyName(pick.ticker);
  const sector = pick.sector ?? getCompanySector(pick.ticker);
  const isNew = previousPick === null;
  const rankDelta = previousPick ? previousPick.rank - pick.rank : 0;
  const scoreDelta = previousPick ? pick.score - previousPick.score : 0;
  const vsText = comparisonLabel ? `vs ${comparisonLabel}` : "vs prior run";

  return (
    <article
      className={`stock-pick-card ${pick.relativeChangePercent >= 0 ? "pick-outperform" : "pick-underperform"}`}
      id={`pick-${pick.ticker}`}
    >
      <div className="stock-pick-header">
        <div className="stock-rank">#{pick.rank}</div>
        <div className="stock-identity">
          <div className="stock-identity-heading">
            <h3>
              <button
                className="ticker-title-btn"
                onClick={onOpenDetail}
                type="button"
              >
                {pick.ticker}
              </button>
            </h3>
            {companyName && <span className="company-name">{companyName}</span>}
            <span className="sector-tag">{sector}</span>
            {isNew && (
              <span
                className="rank-delta-pill rank-new"
                title={`Newly entered Top 10 ${vsText}`}
              >
                New
              </span>
            )}
            {!isNew && rankDelta > 0 && (
              <span
                className="rank-delta-pill rank-up"
                title={`Up ${rankDelta} spot${rankDelta === 1 ? "" : "s"} ${vsText}`}
              >
                ↑ {rankDelta}
              </span>
            )}
            {!isNew && rankDelta < 0 && (
              <span
                className="rank-delta-pill rank-down"
                title={`Down ${Math.abs(rankDelta)} spot${Math.abs(rankDelta) === 1 ? "" : "s"} ${vsText}`}
              >
                ↓ {Math.abs(rankDelta)}
              </span>
            )}
          </div>
          <span>Quote {formatEtDateTime(pick.priceAsOf)}</span>
        </div>
        <div className="stock-header-right">
          <MoveSparkline
            changePercent={pick.changePercent}
            points={pick.sparkline}
          />
          <div className="stock-price">
            <strong>{formatPrice(pick.price)}</strong>
            <span
              className={
                pick.changePercent >= 0 ? "value-up" : "value-down"
              }
            >
              {formatPercent(pick.changePercent)} · {formatSpread(pick.relativeChangePercent)} vs SPY
            </span>
            {pick.sectorEtf && pick.relativeToSectorPercent !== undefined && (
              <span className="sector-etf-spread">
                {formatSpread(pick.relativeToSectorPercent)} vs {pick.sectorEtf}
              </span>
            )}
          </div>
        </div>
      </div>

      {pick.thesis && <p className="stock-thesis">{pick.thesis}</p>}

      <div className="stock-score">
        <div>
          <span>Research signal</span>
          <strong>{pick.score}/100</strong>
          {scoreDelta !== 0 && (
            <span
              className={`score-delta ${scoreDelta > 0 ? "value-up" : "value-down"}`}
              title={`Score changed ${scoreDelta > 0 ? "+" : ""}${scoreDelta} ${vsText}`}
            >
              {scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta}
            </span>
          )}
        </div>
        <div aria-label={pick.scoreLabel} className="score-track" role="img">
          <span style={{ width: `${pick.score}%` }} />
        </div>
        <div className="stock-score-actions">
          <button
            className={`card-inline-action ${isCompared ? "active-compare" : ""}`}
            onClick={onToggleCompare}
            type="button"
          >
            {isCompared ? "Comparing ✓" : "+ Compare"}
          </button>
          <button
            className="card-inline-action"
            onClick={onOpenDetail}
            type="button"
          >
            Research
          </button>
          <button
            aria-expanded={expanded}
            className="card-expand-btn"
            onClick={onToggleExpand}
            type="button"
          >
            {expanded ? "Hide details" : "Show details"}
            <Icon name={expanded ? "chevron-up" : "chevron-down"} size={14} />
          </button>
        </div>
      </div>

      {expanded && (
        <>
          <div className="stock-detail-grid">
            <div>
              <h4>Why it ranked</h4>
              <ul>
                {pick.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>
            <div className="risk-list">
              <h4>Risks to review</h4>
              <ul>
                {pick.risks.map((risk) => (
                  <li key={risk}>{risk}</li>
                ))}
              </ul>
            </div>
          </div>

          {pick.articles.length > 0 && (
            <div className="stock-sources">
              <h4>Recent news ({pick.articles.length})</h4>
              {pick.articles.map((article) => {
                let link: string | null = null;
                try {
                  const url = new URL(article.url);
                  if (url.protocol === "https:") link = url.toString();
                } catch {
                  link = null;
                }
                const domain = extractDomain(article.url);
                return (
                  <div
                    className="source-row"
                    key={`${article.url}-${article.headline}`}
                  >
                    {link ? (
                      <a href={link} rel="noreferrer" target="_blank">
                        {article.headline} <Icon name="external" size={13} />
                      </a>
                    ) : (
                      <span>{article.headline}</span>
                    )}
                    <span>
                      {article.source}
                      {domain ? ` (${domain})` : ""} ·{" "}
                      {formatEtDateTime(article.publishedAt)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </article>
  );
}

