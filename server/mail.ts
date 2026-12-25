import { Resend } from "resend";
import {
  config,
  isBrevoConfigured,
  isEmailConfigured,
  isResendConfigured,
} from "./config.js";
import { getCompanyName } from "./company-names.js";
import { formatScheduleLabel } from "./methodology.js";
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

async function sendWithBrevo({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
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
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  if (!isEmailConfigured) {
    throw new Error(
      "Email is not configured. Set BREVO_API_KEY and BREVO_FROM_EMAIL (or RESEND_API_KEY and RESEND_FROM_EMAIL).",
    );
  }
  if (isBrevoConfigured) {
    await sendWithBrevo({ to, subject, html, text });
    return;
  }
  const response = await getResend().emails.send({
    from: config.resendFromEmail,
    to,
    subject,
    html,
    text,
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
    text: `Confirm your Marketbrief email subscription (${scheduleLabel}): ${link}\n\nIf you did not request this, ignore this message.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#24342b">
        <h1 style="font-size:24px">Confirm your Marketbrief subscription</h1>
        <p>Click below to confirm your Marketbrief research briefing emails (${escapeHtml(scheduleLabel)}) with up to 10 evidence-backed U.S. stock ideas.</p>
        <p><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 18px;background:#326d52;color:#fff;text-decoration:none;border-radius:6px">Confirm subscription</a></p>
        <p style="color:#69766e;font-size:13px">This briefing is informational, not individualized financial advice. If you did not request it, ignore this message.</p>
      </div>`,
  });
}

export async function sendDailyBriefingEmail(
  email: string,
  briefing: DailyBriefing,
  unsubscribeToken: string,
): Promise<void> {
  const unsubscribeUrl = `${config.appBaseUrl}/api/subscriptions/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
  const renderedPicks = briefing.picks
    .map((pick) => {
      const companyName = getCompanyName(pick.ticker);
      const companyLabel = companyName ? ` · ${escapeHtml(companyName)}` : "";
      const links = pick.articles
        .map((article) => {
          const url = safeLink(article.url);
          return url
            ? `<li><a href="${escapeHtml(url)}">${escapeHtml(article.headline)}</a> — ${escapeHtml(article.source)}</li>`
            : "";
        })
        .filter(Boolean)
        .join("");
      return `
        <section style="padding:18px 0;border-bottom:1px solid #e6ebe6">
          <h2 style="margin:0 0 8px;font-size:18px">
            ${pick.rank}. ${escapeHtml(pick.ticker)}${companyLabel} · $${pick.price.toFixed(2)}
          </h2>
          <p style="margin:0 0 8px;color:#56645b">Signal score ${pick.score}/100 (not a probability) · As of ${escapeHtml(pick.priceAsOf)}</p>
          <strong>Why it ranked</strong>
          <ul>${pick.reasons.map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul>
          <strong>Risks to review</strong>
          <ul>${pick.risks.map((risk) => `<li>${escapeHtml(risk)}</li>`).join("")}</ul>
          ${links ? `<strong>Sources</strong><ul>${links}</ul>` : ""}
        </section>`;
    })
    .join("");

  const plainPicks = briefing.picks
    .map((pick) => {
      const companyName = getCompanyName(pick.ticker);
      const companyLabel = companyName ? ` — ${companyName}` : "";
      return `${pick.rank}. ${pick.ticker}${companyLabel} ($${pick.price.toFixed(2)}) — score ${pick.score}/100\n${pick.reasons.join("\n")}\nRisks: ${pick.risks.join(" ")}`;
    })
    .join("\n\n");
  const subject = `Marketbrief: ${briefing.picks.length} stock research ideas for ${briefing.date}`;

  await sendEmail({
    to: email,
    subject,
    text: [
      `Daily U.S. stock research — ${briefing.date}`,
      briefing.marketSummary,
      `Data as of ${briefing.dataAsOf}.`,
      `Coverage: ${briefing.sourceCoverage}`,
      plainPicks || "No stocks met the evidence threshold today.",
      `Informational research only; not investment advice. Unsubscribe: ${unsubscribeUrl}`,
    ].join("\n\n"),
    html: `
      <div style="font-family:Arial,sans-serif;max-width:680px;margin:auto;color:#24342b">
        <p style="color:#66806e;font-size:12px;font-weight:bold;letter-spacing:1px">MARKETBRIEF · ${escapeHtml(briefing.date)}</p>
        <h1 style="font-size:25px">Daily U.S. stock research</h1>
        <p>${escapeHtml(briefing.marketSummary)}</p>
        <p style="color:#68766d;font-size:13px">Data as of ${escapeHtml(briefing.dataAsOf)}. Coverage: ${escapeHtml(briefing.sourceCoverage)}</p>
        ${renderedPicks || "<p>No stocks met today's evidence threshold. We did not force a top-10 list.</p>"}
        <p style="margin-top:24px;color:#748078;font-size:12px">Marketbrief provides general research information, not individualized financial advice or a guarantee of returns.</p>
        <p style="font-size:12px"><a href="${escapeHtml(config.appBaseUrl)}">Open the full briefing</a> · <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p>
      </div>`,
  });
}
