import {
  NEGATIVE_TERMS,
  POSITIVE_TERMS,
  SCORE_THRESHOLD,
  SCORING_FACTORS,
  SCORING_WEIGHTS,
} from "../server/methodology.js";
import { Icon } from "./icons";

export function MethodologyPage() {
  const steps = [
    {
      number: "01",
      title: "Start with current evidence",
      body: "Use licensed U.S. market data and broad news feeds. Require a direct ticker or company match, deduplicate across cards by article ID, and display source domains with ET timestamps.",
      tag: "SOURCE",
    },
    {
      number: "02",
      title: "Screen, don't guess",
      body: `Rank up to 10 noteworthy companies using the published rules-based formula below. Only tickers with at least 1 directly matched headline, a valid quote, and a score of ${SCORE_THRESHOLD}/100 or higher qualify.`,
      tag: "SCREEN",
    },
    {
      number: "03",
      title: "Explain both sides",
      body: "Every idea cites matched headlines, rounded relative spread versus SPY, and specific risk triggers such as negative headline drivers, trailing performance, or thin coverage.",
      tag: "EXPLAIN",
    },
    {
      number: "04",
      title: "Verify before sharing",
      body: "Check that factual statements match retrieved evidence. If data is stale or no stocks clear the threshold, Marketbrief leaves slots empty rather than forcing a list.",
      tag: "VERIFY",
    },
  ];

  return (
    <div className="page-wrap secondary-page">
      <div className="eyebrow">
        <span className="eyebrow-line" />
        THE THINKING BEHIND THE BRIEFING
      </div>
      <section className="welcome-row">
        <div>
          <h1>Clarity over hype.</h1>
          <p className="welcome-subtitle">
            A transparent process for turning market information into research
            prompts.
          </p>
        </div>
      </section>
      <section className="method-hero">
        <div className="method-hero-copy">
          <div className="section-kicker">OUR PROMISE</div>
          <h2>Show the work behind every idea.</h2>
          <p>
            A stock should never appear in a briefing just because an AI says
            so. Marketbrief uses traceable data, published scoring weights, and
            balanced explanations.
          </p>
        </div>
        <div className="method-hero-stamp">
          <Icon name="shield" size={28} />
          <strong>Evidence-led</strong>
          <span>Not a crystal ball</span>
        </div>
      </section>
      <section className="method-grid">
        {steps.map((step) => (
          <article className="method-card" key={step.number}>
            <div className="method-card-top">
              <span className="method-number">{step.number}</span>
              <span className="method-tag">{step.tag}</span>
            </div>
            <h3>{step.title}</h3>
            <p>{step.body}</p>
          </article>
        ))}
      </section>

      <section className="method-table-card" aria-label="Scoring formula and weights">
        <div className="method-table-head">
          <div>
            <div className="section-kicker">PUBLISHED SCORING MODEL</div>
            <h2>Signal score weights &amp; formula</h2>
          </div>
          <span className="demo-badge">
            <span />
            MIN THRESHOLD: {SCORE_THRESHOLD}/100
          </span>
        </div>
        <p className="formula-banner">
          <code>
            score = round(tone × {SCORING_WEIGHTS.tone} + market ×{" "}
            {SCORING_WEIGHTS.market} + coverage × {SCORING_WEIGHTS.coverage})
          </code>
        </p>
        <div className="weights-table-wrap">
          <table className="weights-table">
            <thead>
              <tr>
                <th>Factor</th>
                <th>Weight</th>
                <th>Range</th>
                <th>Formula &amp; notes</th>
              </tr>
            </thead>
            <tbody>
              {SCORING_FACTORS.map((factor) => (
                <tr key={factor.id}>
                  <td>
                    <strong>{factor.label}</strong>
                  </td>
                  <td>
                    <span className="weight-pill">{factor.weightPercent}%</span>
                  </td>
                  <td>{factor.range}</td>
                  <td>
                    <code className="formula-inline">{factor.formula}</code>
                    <p>{factor.description}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="method-ai-note">
          Briefings always use an AI Model first for a batched, context-aware
          sentiment pass to handle negation, framing, and new terms (like
          tariffs or guidance shifts), and fall back to the keyword lists below
          only if the AI Model is unavailable.
        </p>

        <div className="keyword-lists-grid">
          <div>
            <h3>Positive headline terms ({POSITIVE_TERMS.length})</h3>
            <div className="keyword-cloud">
              {POSITIVE_TERMS.map((term) => (
                <span className="kw-chip kw-pos" key={term}>
                  {term}
                </span>
              ))}
            </div>
          </div>
          <div>
            <h3>Negative / risk terms ({NEGATIVE_TERMS.length})</h3>
            <div className="keyword-cloud">
              {NEGATIVE_TERMS.map((term) => (
                <span className="kw-chip kw-neg" key={term}>
                  {term}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="method-disclosure">
        <div className="disclosure-icon">
          <Icon name="shield" size={19} />
        </div>
        <div>
          <strong>Important to know</strong>
          <p>
            Rankings use a deterministic rules-based screen, not a prediction
            model. Briefings are general research information, not
            individualized financial advice, a buy/sell instruction, or a
            guarantee of performance.
          </p>
        </div>
      </section>
    </div>
  );
}
