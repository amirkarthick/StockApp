import { Resend } from "resend";
import {
  config,
  isBrevoConfigured,
  isEmailConfigured,
  isResendConfigured,
} from "./config.js";
import { getCompanyName, getCompanySector } from "./company-names.js";
import { computeRoundedSpread, formatScheduleLabel } from "./methodology.js";
import type { DailyBriefing } from "./types.js";

let resendClient: Resend | undefined;

function getResend(): Resend {
  if (!isResendConfigured) {
    throw new Error(
      "Resend is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL in .env.",
    );
  }
  resendClient ??= new Resend(config.resendApiKey);
  return resendClient;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

function safeLink(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function formatEtDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date)} ET`;
}

function formatPct(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

async function sendWithBrevo({
  to,
  subject,
  html,
  text,
  headers,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}): Promise<void> {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": config.brevoApiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: {
        name: config.brevoFromName,
        email: config.brevoFromEmail,
      },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
      ...(headers ? { headers } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const data = (await response.json()) as { message?: string };
      if (data?.message) detail = data.message;
    } catch {
      // Keep HTTP status fallback
    }
    throw new Error(`Brevo rejected email: ${detail}`);
  }
}

async function sendEmail({
  to,
  subject,
  html,
  text,
  headers,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}): Promise<void> {
  if (!isEmailConfigured) {
    throw new Error(
      "Email is not configured. Set BREVO_API_KEY and BREVO_FROM_EMAIL (or RESEND_API_KEY and RESEND_FROM_EMAIL).",
    );
  }
  if (isBrevoConfigured) {
    await sendWithBrevo({ to, subject, html, text, headers });
    return;
  }
  const response = await getResend().emails.send({
    from: config.resendFromEmail,
    to,
    subject,
    html,
    text,
    ...(headers ? { headers } : {}),
  });
  if (response.error) {
    throw new Error(`Resend rejected email: ${response.error.message}`);
  }
}

export async function sendVerificationEmail(
  email: string,
  verificationToken: string,
): Promise<void> {
  const link = `${config.appBaseUrl}/api/subscriptions/verify?token=${encodeURIComponent(verificationToken)}`;
  const scheduleLabel = formatScheduleLabel(config.dailyCron, config.scheduleTimeZone);
  await sendEmail({
    to: email,
    subject: "Confirm your Marketbrief subscription",
    text: `Confirm your weekday morning Marketbrief email subscription (sent once daily around 8:00 AM ET; web refreshes ${scheduleLabel}): ${link}\n\nIf you did not request this, ignore this message.`,
    html: `
      <div style="background:#f6f7f5;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#1b2824">
        <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e6ebe5;border-radius:12px;padding:28px">
          <p style="margin:0 0 12px;color:#2f765d;font-size:12px;font-weight:700;letter-spacing:1.2px">MARKETBRIEF</p>
          <h1 style="margin:0 0 10px;font-size:22px;color:#1b2824;letter-spacing:-0.4px">Confirm your subscription</h1>
          <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#5d6c63">
            Click below to confirm one weekday morning email (around 8:00 AM ET) with up to 10 evidence-backed U.S. stock ideas. The web app also refreshes ${escapeHtml(scheduleLabel)}.
          </p>
          <p style="margin:0 0 22px">
            <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;background:#2f765d;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:700">Confirm subscription →</a>
          </p>
          <p style="margin:0;color:#829087;font-size:12px;line-height:1.5">
            Informational research only — not financial advice. If you didn&apos;t request this, you can safely ignore this email.
          </p>
        </div>
      </div>`,
  });
}

export async function sendDailyBriefingEmail(
  email: string,
  briefing: DailyBriefing,
  unsubscribeToken: string,
  watchedTickers: string[] = [],
  previousBriefing?: DailyBriefing | null,
): Promise<void> {
  const unsubscribeUrl = `${config.appBaseUrl}/api/subscriptions/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
  const alertsUrl = `${config.appBaseUrl}/api/subscriptions/alerts?token=${encodeURIComponent(unsubscribeToken)}`;
  const spyChange = briefing.benchmarks.find(
    (item) => item.symbol === "SPY",
  )?.changePercent;

  const watchedSet = new Set(
    watchedTickers.map((symbol) => symbol.trim().toUpperCase()).filter(Boolean),
  );
  const watchlistMatches: Array<{
    ticker: string;
    label: string;
    score: number;
    price: number | null;
    changePercent: number;
    tone: string;
    detail: string;
  }> = [];

  for (const symbol of watchedSet) {
    const pick = briefing.picks.find((item) => item.ticker === symbol);
    if (pick) {
      watchlistMatches.push({
        ticker: symbol,
        label: `Shortlisted #${pick.rank}`,
        score: pick.score,
        price: pick.price,
        changePercent: pick.changePercent,
        tone: "positive",
        detail: pick.thesis ?? pick.reasons[0] ?? `Score ${pick.score}/100`,
      });
      continue;
    }
    const candidate = briefing.candidates?.find((item) => item.ticker === symbol);
    if (candidate) {
      const sharpMove = Math.abs(candidate.changePercent) >= 3;
      watchlistMatches.push({
        ticker: symbol,
        label: sharpMove ? "Notable move" : "Screened",
        score: candidate.score,
        price: null,
        changePercent: candidate.changePercent,
        tone: sharpMove ? "warn" : "neutral",
        detail: `${candidate.articleCount} recent headline${candidate.articleCount === 1 ? "" : "s"} · below #10 cutoff`,
      });
    }
  }

  const watchlistSectionHtml =
    watchlistMatches.length > 0
      ? `
          <div style="background:#fffdf7;border:1px solid #e6dcc0;border-left:4px solid #b88a2e;border-radius:10px;padding:14px 16px;margin-bottom:14px">
            <div style="font-size:10px;font-weight:700;color:#8a641b;letter-spacing:1px;text-transform:uppercase;margin-bottom:8px">Your watchlist alerts (${watchlistMatches.length})</div>
            ${watchlistMatches
              .map((item) => {
                const badgeBg =
                  item.tone === "positive"
                    ? "#eaf4ee"
                    : item.tone === "warn"
                      ? "#f9eeeb"
                      : "#eef1ef";
                const badgeColor =
                  item.tone === "positive"
                    ? "#286b4e"
                    : item.tone === "warn"
                      ? "#a64f3e"
                      : "#4c5c52";
                const moveColor = item.changePercent >= 0 ? "#286b4e" : "#a64f3e";
                return `
                  <div style="padding:7px 0;border-top:1px solid #efe7cf;font-size:12px;color:#2c3a32">
                    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">
                      <tr>
                        <td>
                          <strong>${escapeHtml(item.ticker)}</strong>
                          <span style="display:inline-block;margin-left:6px;padding:2px 6px;border-radius:999px;background:${badgeBg};color:${badgeColor};font-size:10px;font-weight:700">${escapeHtml(item.label)}</span>
                        </td>
                        <td style="text-align:right;white-space:nowrap;font-weight:700;color:${moveColor}">
                          ${item.price !== null ? `$${item.price.toFixed(2)} · ` : ""}${formatPct(item.changePercent)} · ${item.score}/100
                        </td>
                      </tr>
                    </table>
                    <div style="margin-top:3px;color:#5c685f;font-size:11px;line-height:1.45">${escapeHtml(item.detail)}</div>
                  </div>`;
              })
              .join("")}
          </div>`
      : "";

  const watchlistSectionText =
    watchlistMatches.length > 0
      ? `YOUR WATCHLIST ALERTS:\n${watchlistMatches
          .map(
            (item) =>
              `- ${item.ticker} [${item.label}] ${formatPct(item.changePercent)} (score ${item.score}/100) — ${item.detail}`,
          )
          .join("\n")}`
      : "";

  const benchmarkCells = briefing.benchmarks
    .slice(0, 4)
    .map((item) => {
      const color = item.changePercent >= 0 ? "#286b4e" : "#a64f3e";
      const bg = item.changePercent >= 0 ? "#eaf4ee" : "#f9eeeb";
      return `
        <td style="padding:4px">
          <div style="background:${bg};border-radius:8px;padding:8px 10px;text-align:center">
            <div style="font-size:10px;font-weight:700;color:#5b6b61;letter-spacing:0.6px">${escapeHtml(item.symbol)}</div>
            <div style="font-size:13px;font-weight:700;color:${color};margin-top:2px">${formatPct(item.changePercent)}</div>
          </div>
        </td>`;
    })
    .join("");

  const previousPicksMap = new Map(
    (previousBriefing?.picks ?? []).map((item) => [item.ticker, item]),
  );
  const hasPreviousBriefing = Boolean(
    previousBriefing && previousBriefing.date !== briefing.date,
  );

  const renderedPicks = briefing.picks
    .map((pick) => {
      const companyName = getCompanyName(pick.ticker);
      const sector = pick.sector ?? getCompanySector(pick.ticker);
      const spread =
        spyChange !== undefined
          ? computeRoundedSpread(pick.changePercent, spyChange)
          : pick.relativeChangePercent;
      const moveColor = pick.changePercent >= 0 ? "#286b4e" : "#a64f3e";
      const moveBg = pick.changePercent >= 0 ? "#eaf4ee" : "#f9eeeb";
      const accent = spread >= 0 ? "#2f765d" : "#c77b68";

      const prevPick = hasPreviousBriefing
        ? previousPicksMap.get(pick.ticker)
        : undefined;
      let rankBadgeHtml = "";
      let scoreDeltaHtml = "";
      let rankDeltaText = "";
      if (hasPreviousBriefing) {
        if (!prevPick) {
          rankBadgeHtml = `<span style="display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;background:#e8f2ec;color:#286b4e;font-size:10px;font-weight:700">New</span>`;
          rankDeltaText = " (New)";
        } else {
          const rankDiff = prevPick.rank - pick.rank;
          if (rankDiff > 0) {
            rankBadgeHtml = `<span style="display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;background:#e8f2ec;color:#286b4e;font-size:10px;font-weight:700">↑ ${rankDiff}</span>`;
            rankDeltaText = ` (↑${rankDiff})`;
          } else if (rankDiff < 0) {
            rankBadgeHtml = `<span style="display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;background:#f9eeeb;color:#a64f3e;font-size:10px;font-weight:700">↓ ${Math.abs(rankDiff)}</span>`;
            rankDeltaText = ` (↓${Math.abs(rankDiff)})`;
          }
          const scoreDiff = pick.score - prevPick.score;
          if (scoreDiff !== 0) {
            const dColor = scoreDiff > 0 ? "#286b4e" : "#a64f3e";
            scoreDeltaHtml = ` <span style="color:${dColor};font-weight:700">${scoreDiff > 0 ? `+${scoreDiff}` : scoreDiff}</span>`;
          }
        }
      }

      const sectorSpreadHtml =
        pick.sectorEtf && pick.relativeToSectorPercent !== undefined
          ? `<div style="margin-top:4px;font-size:10px;font-weight:700;color:${pick.relativeToSectorPercent >= 0 ? "#286b4e" : "#a64f3e"}">${pick.relativeToSectorPercent >= 0 ? "+" : ""}${pick.relativeToSectorPercent.toFixed(1)} pp vs ${escapeHtml(pick.sectorEtf)}</div>`
          : "";

      const thesisHtml = pick.thesis
        ? `<div style="margin:10px 0 0;padding:10px 12px;border-radius:8px;background:#f4f8f5;border:1px solid #e3ebe5;font-size:12px;line-height:1.5;color:#2c3d34">${escapeHtml(pick.thesis)}</div>`
        : "";

      const quoteLabel = pick.priceAsOf
        ? `Quote ${formatEtDateTime(pick.priceAsOf)}`
        : "";

      const reasons = pick.reasons.map((reason) =>
        reason.replace(/; context-aware tone is /i, "; AI context-aware tone is "),
      );

      const links = pick.articles
        .slice(0, 3)
        .map((article) => {
          const url = safeLink(article.url);
          return url
            ? `<li style="margin:0 0 4px"><a href="${escapeHtml(url)}" style="color:#2f765d;text-decoration:none;font-weight:600">${escapeHtml(article.headline)}</a> <span style="color:#8b968e">· ${escapeHtml(article.source)}</span></li>`
            : "";
        })
        .filter(Boolean)
        .join("");

      return `
        <div style="margin:0 0 14px;background:#ffffff;border:1px solid #e6ebe5;border-left:4px solid ${accent};border-radius:10px;padding:16px">
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">
            <tr>
              <td style="vertical-align:top;padding-right:8px">
                <span style="display:inline-block;background:#edf4ef;color:#2e6b4f;font-size:11px;font-weight:800;border-radius:6px;padding:3px 7px;margin-right:6px">#${pick.rank}</span>
                <span style="font-size:16px;font-weight:800;color:#1b2824">${escapeHtml(pick.ticker)}</span>
                ${companyName ? `<span style="font-size:12px;color:#68776e"> · ${escapeHtml(companyName)}</span>` : ""}
                <span style="display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;background:#f1f4f2;color:#5c6b62;font-size:10px;font-weight:600">${escapeHtml(sector)}</span>
                ${rankBadgeHtml}
                ${quoteLabel ? `<div style="margin-top:4px;font-size:10px;color:#7a887f">${escapeHtml(quoteLabel)}${rankDeltaText ? "" : ""}</div>` : ""}
              </td>
              <td style="vertical-align:top;text-align:right;white-space:nowrap">
                <div style="font-size:15px;font-weight:800;color:#1b2824">$${pick.price.toFixed(2)}</div>
                <span style="display:inline-block;margin-top:4px;padding:2px 8px;border-radius:999px;background:${moveBg};color:${moveColor};font-size:11px;font-weight:700">${formatPct(pick.changePercent)} · ${spread >= 0 ? "+" : ""}${spread.toFixed(1)} pp vs SPY</span>
                ${sectorSpreadHtml}
              </td>
            </tr>
          </table>

          ${thesisHtml}

          <div style="margin:12px 0;background:#f5f8f5;border-radius:6px;padding:8px 10px">
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">
              <tr>
                <td style="font-size:11px;color:#6b7970;font-weight:600;width:170px;white-space:nowrap">Research signal <strong style="color:#1b2824">${pick.score}/100</strong>${scoreDeltaHtml}</td>
                <td style="padding-left:8px">
                  <div style="height:6px;background:#e3eae3;border-radius:999px;overflow:hidden">
                    <div style="height:6px;width:${Math.max(0, Math.min(100, pick.score))}%;background:#2f765d;border-radius:999px"></div>
                  </div>
                </td>
              </tr>
            </table>
          </div>

          <div style="font-size:12px;line-height:1.5;color:#415248">
            <strong style="color:#25382e">Why it ranked</strong>
            <ul style="margin:4px 0 8px;padding-left:18px;color:#526359">${reasons.map((reason) => `<li style="margin:0 0 3px">${escapeHtml(reason)}</li>`).join("")}</ul>
            <strong style="color:#7d4f2b">Risks to review</strong>
            <ul style="margin:4px 0 ${links ? "8px" : "0"};padding-left:18px;color:#805a46">${pick.risks.map((risk) => `<li style="margin:0 0 3px">${escapeHtml(risk)}</li>`).join("")}</ul>
            ${links ? `<strong style="color:#25382e">Recent news (${pick.articles.slice(0, 3).length})</strong><ul style="margin:4px 0 0;padding-left:18px">${links}</ul>` : ""}
          </div>
        </div>`;
    })
    .join("");

  const plainPicks = briefing.picks
    .map((pick) => {
      const companyName = getCompanyName(pick.ticker);
      const companyLabel = companyName ? ` — ${companyName}` : "";
      const sectorLine =
        pick.sectorEtf && pick.relativeToSectorPercent !== undefined
          ? ` | ${pick.relativeToSectorPercent >= 0 ? "+" : ""}${pick.relativeToSectorPercent.toFixed(1)} pp vs ${pick.sectorEtf}`
          : "";
      const thesisLine = pick.thesis ? `${pick.thesis}\n` : "";
      return `${pick.rank}. ${pick.ticker}${companyLabel} ($${pick.price.toFixed(2)}, ${formatPct(pick.changePercent)}${sectorLine}) — Research signal ${pick.score}/100\n${thesisLine}${pick.reasons.join("\n")}\nRisks: ${pick.risks.join(" ")}`;
    })
    .join("\n\n");
  const alertSuffix =
    watchlistMatches.length > 0
      ? ` (${watchlistMatches.length} watchlist alert${watchlistMatches.length === 1 ? "" : "s"})`
      : "";
  const subject = `Marketbrief: ${briefing.picks.length} ranked signals${alertSuffix} · ${briefing.date}`;
  const dataAsOfLabel = formatEtDateTime(briefing.dataAsOf);

  await sendEmail({
    to: email,
    subject,
    headers: {
      "List-Unsubscribe": `<${unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
    text: [
      `Marketbrief — ${briefing.date} (Data as of ${dataAsOfLabel})`,
      briefing.marketSummary,
      ...(watchlistSectionText ? [watchlistSectionText] : []),
      plainPicks || "No stocks met the evidence threshold today.",
      `Open full briefing: ${config.appBaseUrl}`,
      `Manage watchlist alerts: ${alertsUrl}`,
      `Informational research only; not investment advice. Unsubscribe: ${unsubscribeUrl}`,
    ].join("\n\n"),
    html: `
      <div style="background:#f4f6f3;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#1b2824">
        <div style="max-width:640px;margin:0 auto">
          <div style="background:#182720;border-radius:12px 12px 0 0;padding:22px 24px;color:#edf4ef">
            <p style="margin:0 0 6px;color:#7fd0a9;font-size:11px;font-weight:700;letter-spacing:1.3px">MARKETBRIEF · DAILY SCREEN · ${escapeHtml(briefing.date)}</p>
            <h1 style="margin:0 0 6px;font-size:22px;color:#ffffff;letter-spacing:-0.4px">Today&apos;s top ${briefing.picks.length} ranked signals</h1>
            <p style="margin:0;color:#b8c8be;font-size:12px">Data as of ${escapeHtml(dataAsOfLabel)} · AI-powered investment research — without the black box</p>
          </div>

          <div style="background:#ffffff;border:1px solid #e6ebe5;border-top:0;padding:16px 20px;margin-bottom:14px;border-radius:0 0 12px 12px">
            <div style="font-size:10px;font-weight:700;color:#7b8a81;letter-spacing:1px;text-transform:uppercase;margin-bottom:6px">Market pulse</div>
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">
              <tr>${benchmarkCells}</tr>
            </table>
          </div>

          ${watchlistSectionHtml}

          ${renderedPicks || '<div style="background:#ffffff;border:1px solid #e6ebe5;border-radius:10px;padding:20px;font-size:13px;color:#5d6c63">No stocks met today&apos;s evidence threshold. We did not force a top-10 list.</div>'}

          <div style="text-align:center;margin:20px 0 18px">
            <a href="${escapeHtml(config.appBaseUrl)}" style="display:inline-block;padding:12px 22px;background:#2f765d;color:#ffffff;text-decoration:none;border-radius:8px;font-size:13px;font-weight:700">Open full interactive briefing →</a>
          </div>

          <div style="padding:14px 16px;border-top:1px solid #dde3dd;font-size:11px;line-height:1.6;color:#7d8a81;text-align:center">
            <p style="margin:0 0 6px">Marketbrief provides general research information — not individualized financial advice or a promise of returns.</p>
            <p style="margin:0"><a href="${escapeHtml(alertsUrl)}" style="color:#2f765d;text-decoration:none">Watchlist alerts</a> · <a href="${escapeHtml(config.appBaseUrl)}/methodology" style="color:#2f765d;text-decoration:none">Methodology</a> · <a href="${escapeHtml(unsubscribeUrl)}" style="color:#7d8a81;text-decoration:underline">Unsubscribe</a></p>
          </div>
        </div>
      </div>`,
  });
}
