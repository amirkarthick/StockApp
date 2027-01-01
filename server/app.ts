import express, { type Request, type Response } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  activateSubscriber,
  addActiveSubscriber,
  beginDelivery,
  deactivateSubscriber,
  deleteSubscriber,
  findSubscriber,
  findSubscriberByVerificationToken,
  finishDelivery,
  getBriefingByDate,
  getBriefingId,
  getBriefingRunsByDate,
  getBriefingsByMonth,
  getBriefingsSince,
  getLatestBriefing,
  getRecentBriefings,
  getSubscriberByUnsubscribeToken,
  listAiLogs,
  listAllSubscribers,
  listBriefingDates,
  saveAiLog,
  savePendingSubscriber,
  setSubscriberActive,
  updateSubscriberWatchlist,
} from "./db.js";
import { getAllUniverseTickers, getCompanySector } from "./company-names.js";
import {
  config,
  isAiConfigured,
  isEmailConfigured,
  isMarketConfigured,
} from "./config.js";
import { formatScheduleLabel, getMarketClosedReason } from "./methodology.js";
import { sendDailyBriefingEmail, sendVerificationEmail } from "./mail.js";
import { getStockResearchMetrics } from "./providers/finnhub.js";
import { runDailyBriefing } from "./jobs.js";

const app = express();
app.disable("x-powered-by");
if (process.env.VERCEL === "1") app.set("trust proxy", 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: false, limit: "16kb" }));

const subscribeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many subscription requests. Try again later." },
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many login attempts. Try again later." },
});

const askLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Question limit reached (15/hour). Try again later." },
});

const metricsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many stock lookup requests. Try again shortly." },
});

// Prevent caching or Referer leakage on private subscriber token routes
app.use(
  ["/api/subscriptions/verify", "/api/subscriptions/alerts", "/api/subscriptions/unsubscribe"],
  (_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Referrer-Policy", "no-referrer");
    next();
  },
);

const ADMIN_COOKIE_NAME = "marketbrief_admin";
const ADMIN_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function getAdminSecret(): string {
  return config.adminPassword;
}

function signAdminSession(secret: string): string {
  const payload = Buffer.from(
    JSON.stringify({ exp: Date.now() + ADMIN_SESSION_TTL_MS }),
  ).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyAdminSession(token: string | undefined, secret: string): boolean {
  if (!token || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, suppliedSig] = parts;
  if (!payload || !suppliedSig) return false;
  const expectedSig = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  if (!safeEqual(suppliedSig, expectedSig)) return false;
  try {
    const decoded = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { exp?: number };
    return typeof decoded.exp === "number" && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function isAdminAuthenticated(request: Request): boolean {
  const secret = getAdminSecret();
  if (!secret) return false;
  const authorization = request.get("authorization") ?? "";
  const suppliedKey = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";
  if (suppliedKey && config.adminApiKey && safeEqual(suppliedKey, config.adminApiKey)) {
    return true;
  }
  const cookies = parseCookies(request.get("cookie"));
  return verifyAdminSession(cookies[ADMIN_COOKIE_NAME], secret);
}

function setAdminCookie(response: Response, token: string): void {
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.floor(ADMIN_SESSION_TTL_MS / 1000)}`,
  ];
  if (isProd) parts.push("Secure");
  response.setHeader("Set-Cookie", parts.join("; "));
}

function clearAdminCookie(response: Response): void {
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
  const parts = [
    `${ADMIN_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isProd) parts.push("Secure");
  response.setHeader("Set-Cookie", parts.join("; "));
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function htmlPage(title: string, message: string): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="font:16px system-ui;max-width:600px;margin:12vh auto;padding:24px;color:#24342b"><h1>${title}</h1><p>${message}</p><p><a href="${config.appBaseUrl}">Return to Marketbrief</a></p></body></html>`;
}

app.get("/api/status", async (_request, response) => {
  const latest = await getLatestBriefing();
  const scheduleLabel = formatScheduleLabel(
    config.dailyCron,
    config.scheduleTimeZone,
  );
  response.json({
    marketProviderConfigured: isMarketConfigured,
    emailProviderConfigured: isEmailConfigured,
    aiConfigured: isAiConfigured,
    schedule: scheduleLabel,
    scheduleTimeZone: config.scheduleTimeZone,
    universeCount: config.stockUniverse.length,
    lastGeneratedAt: latest?.generatedAt ?? null,
    dataAsOf: latest?.dataAsOf ?? null,
  });
});

const ONE_YEAR_ROLLUP_TTL_MS = 15 * 60 * 1000;
let oneYearRollupCache: {
  expiresAt: number;
  data: {
    sinceDate: string;
    totalSavedDays: number;
    tickers: Array<{
      ticker: string;
      daysFeatured: number;
      avgScore: number;
      peakScore: number;
      bestRank: number;
      firstDate: string;
      firstPrice: number;
      latestDate: string;
      latestPrice: number;
      changeSinceFirstPercent: number;
    }>;
  };
} | null = null;

async function getOneYearRollup() {
  if (oneYearRollupCache && oneYearRollupCache.expiresAt > Date.now()) {
    return oneYearRollupCache.data;
  }
  const sinceDate = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const yearBriefings = await getBriefingsSince(sinceDate, 366);
  const stats = new Map<
    string,
    {
      ticker: string;
      daysFeatured: number;
      totalScore: number;
      peakScore: number;
      bestRank: number;
      firstDate: string;
      firstPrice: number;
      latestDate: string;
      latestPrice: number;
    }
  >();
  for (const briefing of yearBriefings) {
    for (const pick of briefing.picks) {
      const existing = stats.get(pick.ticker);
      if (!existing) {
        stats.set(pick.ticker, {
          ticker: pick.ticker,
          daysFeatured: 1,
          totalScore: pick.score,
          peakScore: pick.score,
          bestRank: pick.rank,
          firstDate: briefing.date,
          firstPrice: pick.price,
          latestDate: briefing.date,
          latestPrice: pick.price,
        });
      } else {
        existing.daysFeatured += 1;
        existing.totalScore += pick.score;
        existing.peakScore = Math.max(existing.peakScore, pick.score);
        existing.bestRank = Math.min(existing.bestRank, pick.rank);
        existing.latestDate = briefing.date;
        existing.latestPrice = pick.price;
      }
    }
  }
  const data = {
    sinceDate,
    totalSavedDays: yearBriefings.length,
    tickers: [...stats.values()]
      .map((item) => ({
        ticker: item.ticker,
        daysFeatured: item.daysFeatured,
        avgScore: Math.round(item.totalScore / item.daysFeatured),
        peakScore: item.peakScore,
        bestRank: item.bestRank,
        firstDate: item.firstDate,
        firstPrice: Number(item.firstPrice.toFixed(2)),
        latestDate: item.latestDate,
        latestPrice: Number(item.latestPrice.toFixed(2)),
        changeSinceFirstPercent:
          item.firstPrice > 0
            ? Number(
                (((item.latestPrice - item.firstPrice) / item.firstPrice) * 100).toFixed(2),
              )
            : 0,
      }))
      .sort((a, b) => b.daysFeatured - a.daysFeatured || b.avgScore - a.avgScore)
      .slice(0, 60),
  };
  oneYearRollupCache = {
    expiresAt: Date.now() + ONE_YEAR_ROLLUP_TTL_MS,
    data,
  };
  return data;
}

app.post("/api/ask", askLimiter, async (request: Request, response: Response) => {
  if (!isAiConfigured) {
    response.status(503).json({
      error:
        "Ask Marketbrief is not configured yet. Add GEMINI_API_KEY to your server environment variables.",
    });
    return;
  }

  const question =
    typeof request.body?.question === "string"
      ? request.body.question.trim().slice(0, 400)
      : "";
  const rawTicker =
    typeof request.body?.ticker === "string"
      ? request.body.ticker.trim().toUpperCase()
      : "";
  const ticker = /^[A-Z.]{1,10}$/.test(rawTicker) ? rawTicker : null;

  if (question.length < 2) {
    response.status(400).json({ error: "Enter a short question." });
    return;
  }

  try {
    const [latest, recentBriefings, oneYearRollup] = await Promise.all([
      getLatestBriefing(),
      getRecentBriefings(7),
      getOneYearRollup().catch(() => null),
    ]);

    const todayRuns = latest
      ? await getBriefingRunsByDate(latest.date).catch(() => [])
      : [];

    // Detect any tickers mentioned in the question (up to 3, drawer ticker first)
    const knownTickers = new Set(getAllUniverseTickers());
    if (latest) {
      latest.picks.forEach((p) => knownTickers.add(p.ticker));
      (latest.candidates ?? []).forEach((c) => knownTickers.add(c.ticker));
    }
    const mentioned = new Set<string>();
    if (ticker) mentioned.add(ticker);
    const words = question.toUpperCase().match(/\b[A-Z.]{1,6}\b/g) ?? [];
    for (const word of words) {
      if (mentioned.size >= 3) break;
      if (knownTickers.has(word)) mentioned.add(word);
    }

    const fundamentalsByTicker: Record<string, unknown> = {};
    if (isMarketConfigured && mentioned.size > 0) {
      await Promise.all(
        [...mentioned].map(async (symbol) => {
          try {
            fundamentalsByTicker[symbol] = await getStockResearchMetrics(symbol);
          } catch {
            // Skip if Finnhub call fails for one symbol
          }
        }),
      );
    }

    const contextPayload = {
      briefingDate: latest?.date ?? null,
      generatedAt: latest?.generatedAt ?? null,
      dataAsOf: latest?.dataAsOf ?? null,
      sourceCoverage: latest?.sourceCoverage ?? null,
      warnings: latest?.warnings ?? [],
      benchmarks: latest?.benchmarks ?? [],
      topPicksFull:
        latest?.picks.map((pick) => ({
          rank: pick.rank,
          ticker: pick.ticker,
          sector: pick.sector ?? getCompanySector(pick.ticker),
          price: pick.price,
          changePercent: Number(pick.changePercent.toFixed(2)),
          relativeChangePercent: Number(pick.relativeChangePercent.toFixed(2)),
          score: pick.score,
          scoreBreakdown: pick.scoreBreakdown ?? null,
          newsTone: pick.newsTone,
          reasons: pick.reasons,
          risks: pick.risks,
          headlines: pick.articles.map((a) => ({
            headline: a.headline,
            source: a.source,
            publishedAt: a.publishedAt,
          })),
        })) ?? [],
      otherScreenedCandidates: latest?.candidates ?? [],
      todayIntradayRuns: todayRuns.map((run) => ({
        slot: run.slot,
        generatedAt: run.generatedAt,
        dataAsOf: run.dataAsOf,
        picks: run.briefing.picks.map((p) => ({
          rank: p.rank,
          ticker: p.ticker,
          score: p.score,
          price: p.price,
          changePercent: Number(p.changePercent.toFixed(2)),
        })),
      })),
      recentDailyHistory: recentBriefings.map((b) => ({
        date: b.date,
        spyChange:
          b.benchmarks.find((item) => item.symbol === "SPY")?.changePercent ??
          null,
        picks: b.picks.map((p) => ({
          rank: p.rank,
          ticker: p.ticker,
          score: p.score,
          price: p.price,
          changePercent: Number(p.changePercent.toFixed(2)),
        })),
      })),
      oneYearRollup,
      focusedTicker: ticker,
      liveFundamentals: fundamentalsByTicker,
    };

    const systemInstruction = [
      "You are Marketbrief's grounded research assistant.",
      "Answer strictly using ONLY the JSON data provided below from Marketbrief's latest briefing and Finnhub fundamentals.",
      "If a fact, price, date, or metric is missing or null in the data, explicitly say it is not available in the current data rather than guessing.",
      "Explain concepts clearly and concisely (max 4 short bullet points or 1 short paragraph) for an independent retail researcher.",
      "NEVER give buy, sell, or hold instructions, price targets, or guarantees of returns. Always keep the tone calm, balanced, and informational.",
    ].join(" ");

    const startedAt = Date.now();
    const askInputPreview = JSON.stringify(
      {
        question,
        focusedTicker: ticker,
        contextSummary: {
          briefingDate: latest?.date ?? null,
          picksCount: latest?.picks.length ?? 0,
          recentDays: recentBriefings.length,
          liveFundamentalsTickers: Object.keys(fundamentalsByTicker),
        },
        contextPayload,
      },
      null,
      2,
    );

    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
    const aiResponse = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `MARKETBRIEF_DATA:\n${JSON.stringify(contextPayload)}\n\nUSER_QUESTION:\n${question}`,
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 450,
        },
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!aiResponse.ok) {
      let detail = `HTTP ${aiResponse.status}`;
      try {
        const errData = (await aiResponse.json()) as {
          error?: { message?: string };
        };
        if (errData?.error?.message) detail = errData.error.message;
      } catch {
        // Keep status fallback
      }
      await saveAiLog({
        feature: "ask",
        model: config.geminiModel,
        status: "error",
        latencyMs: Date.now() - startedAt,
        inputPreview: askInputPreview,
        outputPreview: "",
        errorMessage: detail,
      });
      response.status(502).json({ error: `AI request failed: ${detail}` });
      return;
    }

    const aiJson = (await aiResponse.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
      };
    };
    const answer =
      aiJson.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim() ?? "";

    if (!answer) {
      await saveAiLog({
        feature: "ask",
        model: config.geminiModel,
        status: "error",
        latencyMs: Date.now() - startedAt,
        inputTokens: aiJson.usageMetadata?.promptTokenCount ?? null,
        outputTokens: aiJson.usageMetadata?.candidatesTokenCount ?? null,
        inputPreview: askInputPreview,
        outputPreview: "",
        errorMessage: "Empty answer returned.",
      });
      response
        .status(502)
        .json({ error: "No answer returned. Please try rephrasing." });
      return;
    }

    await saveAiLog({
      feature: "ask",
      model: config.geminiModel,
      status: "ok",
      latencyMs: Date.now() - startedAt,
      inputTokens: aiJson.usageMetadata?.promptTokenCount ?? null,
      outputTokens: aiJson.usageMetadata?.candidatesTokenCount ?? null,
      inputPreview: askInputPreview,
      outputPreview: answer,
    });

    response.json({ answer });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not answer question.";
    response.status(502).json({ error: message });
  }
});

app.get("/api/briefings/latest", async (_request, response) => {
  const recent = await getRecentBriefings(2);
  const briefing = recent[0] ?? null;
  let previousBriefing = recent[1] ?? null;
  let comparisonLabel: string | null = previousBriefing?.date ?? null;

  if (briefing) {
    try {
      const todayRuns = await getBriefingRunsByDate(briefing.date);
      if (todayRuns.length >= 2) {
        const priorRun = todayRuns[todayRuns.length - 2];
        if (priorRun) {
          previousBriefing = priorRun.briefing;
          comparisonLabel = `${priorRun.slot.charAt(0).toUpperCase() + priorRun.slot.slice(1)} run`;
        }
      }
    } catch {
      // Keep prior-day briefing comparison fallback
    }
  }

  response.json({
    briefing,
    comparisonLabel,
    previousPicks: previousBriefing
      ? previousBriefing.picks.map((pick) => ({
          ticker: pick.ticker,
          rank: pick.rank,
          score: pick.score,
        }))
      : [],
  });
});

const earningsCalendarCache = new Map<
  string,
  {
    expiresAt: number;
    items: Array<{
      ticker: string;
      date: string;
      daysAway: number;
      hour: string | null;
      epsEstimate: number | null;
    }>;
  }
>();

app.get("/api/stocks/metrics", metricsLimiter, async (request, response) => {
  if (request.query.calendar === "1") {
    if (!isMarketConfigured) {
      response.status(503).json({ error: "Market data provider not configured." });
      return;
    }
    try {
      const latest = await getLatestBriefing();
      const symbols = (latest?.picks ?? []).map((p) => p.ticker);
      const cacheKey = symbols.join(",");
      const cached = earningsCalendarCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        response.json({ upcoming: cached.items });
        return;
      }
      const results = await Promise.all(
        symbols.map(async (ticker) => {
          try {
            const metrics = await getStockResearchMetrics(ticker);
            if (!metrics.nextEarnings || metrics.nextEarnings.daysAway > 35) {
              return null;
            }
            return {
              ticker,
              date: metrics.nextEarnings.date,
              daysAway: metrics.nextEarnings.daysAway,
              hour: metrics.nextEarnings.hour,
              epsEstimate: metrics.nextEarnings.epsEstimate,
            };
          } catch {
            return null;
          }
        }),
      );
      const items = results
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => a.daysAway - b.daysAway || a.ticker.localeCompare(b.ticker));
      earningsCalendarCache.set(cacheKey, {
        expiresAt: Date.now() + 30 * 60 * 1000,
        items,
      });
      response.json({ upcoming: items });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not load earnings calendar.";
      response.status(502).json({ error: message });
    }
    return;
  }

  const symbol =
    typeof request.query.symbol === "string"
      ? request.query.symbol.trim().toUpperCase()
      : "";
  if (!/^[A-Z.]{1,10}$/.test(symbol)) {
    response.status(400).json({ error: "Enter a valid stock symbol." });
    return;
  }
  if (!isMarketConfigured) {
    response.status(503).json({ error: "Market data provider not configured." });
    return;
  }
  try {
    const metrics = await getStockResearchMetrics(symbol);
    response.json({ metrics });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not load stock metrics.";
    response.status(502).json({ error: message });
  }
});

app.get("/api/briefings/history", async (request, response) => {
  const dateParam =
    typeof request.query.date === "string" ? request.query.date.trim() : "";
  const monthParam =
    typeof request.query.month === "string" ? request.query.month.trim() : "";
  const datesOnly = request.query.dates === "1";

  if (datesOnly) {
    const dates = await listBriefingDates(180);
    const months = [...new Set(dates.map((date) => date.slice(0, 7)))];
    response.json({ dates, months });
    return;
  }

  if (dateParam) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      response.status(400).json({ error: "Invalid date format. Use YYYY-MM-DD." });
      return;
    }
    const [briefing, runs, dates] = await Promise.all([
      getBriefingByDate(dateParam),
      getBriefingRunsByDate(dateParam),
      listBriefingDates(180),
    ]);
    const months = [...new Set(dates.map((date) => date.slice(0, 7)))];
    response.json({ date: dateParam, briefing, runs, dates, months });
    return;
  }

  if (monthParam) {
    if (!/^\d{4}-\d{2}$/.test(monthParam)) {
      response.status(400).json({ error: "Invalid month format. Use YYYY-MM." });
      return;
    }
    const [monthBriefings, dates] = await Promise.all([
      getBriefingsByMonth(monthParam),
      listBriefingDates(180),
    ]);
    const months = [...new Set(dates.map((date) => date.slice(0, 7)))];

    const tickerStats = new Map<
      string,
      {
        ticker: string;
        sector: string;
        daysFeatured: number;
        totalScore: number;
        peakScore: number;
        bestRank: number;
        firstDate: string;
        firstPrice: number;
        latestDate: string;
        latestPrice: number;
      }
    >();

    for (const briefing of monthBriefings) {
      for (const pick of briefing.picks) {
        const existing = tickerStats.get(pick.ticker);
        if (!existing) {
          tickerStats.set(pick.ticker, {
            ticker: pick.ticker,
            sector: pick.sector ?? getCompanySector(pick.ticker),
            daysFeatured: 1,
            totalScore: pick.score,
            peakScore: pick.score,
            bestRank: pick.rank,
            firstDate: briefing.date,
            firstPrice: pick.price,
            latestDate: briefing.date,
            latestPrice: pick.price,
          });
        } else {
          existing.daysFeatured += 1;
          existing.totalScore += pick.score;
          existing.peakScore = Math.max(existing.peakScore, pick.score);
          existing.bestRank = Math.min(existing.bestRank, pick.rank);
          existing.latestDate = briefing.date;
          existing.latestPrice = pick.price;
        }
      }
    }

    const summary = [...tickerStats.values()]
      .map((item) => ({
        ticker: item.ticker,
        sector: item.sector,
        daysFeatured: item.daysFeatured,
        avgScore: Math.round(item.totalScore / item.daysFeatured),
        peakScore: item.peakScore,
        bestRank: item.bestRank,
        firstDate: item.firstDate,
        firstPrice: item.firstPrice,
        latestDate: item.latestDate,
        latestPrice: item.latestPrice,
        priceChangePercent:
          item.firstPrice > 0
            ? ((item.latestPrice - item.firstPrice) / item.firstPrice) * 100
            : 0,
      }))
      .sort(
        (a, b) =>
          b.daysFeatured - a.daysFeatured ||
          b.avgScore - a.avgScore ||
          a.ticker.localeCompare(b.ticker),
      );

    const days = monthBriefings.map((briefing) => ({
      date: briefing.date,
      generatedAt: briefing.generatedAt,
      dataAsOf: briefing.dataAsOf,
      pickCount: briefing.picks.length,
      spyChange:
        briefing.benchmarks.find((item) => item.symbol === "SPY")?.changePercent ??
        null,
      topTickers: briefing.picks.slice(0, 3).map((pick) => pick.ticker),
    }));

    const trackedMultiDay = summary.filter((item) => item.daysFeatured > 1);
    const avgReturnPercent =
      trackedMultiDay.length > 0
        ? trackedMultiDay.reduce((sum, i) => sum + i.priceChangePercent, 0) /
          trackedMultiDay.length
        : null;
    const winCount = trackedMultiDay.filter(
      (i) => i.priceChangePercent > 0,
    ).length;
    const winRatePercent =
      trackedMultiDay.length > 0
        ? Math.round((winCount / trackedMultiDay.length) * 100)
        : null;
    const sortedByReturn = [...trackedMultiDay].sort(
      (a, b) => b.priceChangePercent - a.priceChangePercent,
    );
    const firstSpy = monthBriefings[0]?.benchmarks.find(
      (b) => b.symbol === "SPY",
    )?.close;
    const lastSpy = monthBriefings[monthBriefings.length - 1]?.benchmarks.find(
      (b) => b.symbol === "SPY",
    )?.close;
    const spyReturnPercent =
      monthBriefings.length > 1 && firstSpy && lastSpy && firstSpy > 0
        ? ((lastSpy - firstSpy) / firstSpy) * 100
        : null;

    const scorecard = {
      trackedCount: trackedMultiDay.length,
      avgReturnPercent,
      winRatePercent,
      winCount,
      spyReturnPercent,
      bestTicker: sortedByReturn[0]
        ? {
            ticker: sortedByReturn[0].ticker,
            returnPercent: sortedByReturn[0].priceChangePercent,
          }
        : null,
      worstTicker:
        sortedByReturn.length > 1
          ? {
              ticker: sortedByReturn[sortedByReturn.length - 1]!.ticker,
              returnPercent:
                sortedByReturn[sortedByReturn.length - 1]!.priceChangePercent,
            }
          : null,
    };

    response.json({
      month: monthParam,
      dates,
      months,
      dayCount: monthBriefings.length,
      summary,
      days,
      scorecard,
    });
    return;
  }

  const rawLimit = Number(request.query.limit ?? 14);
  const limit = Number.isFinite(rawLimit) ? Math.min(30, Math.max(1, rawLimit)) : 14;
  const briefings = await getRecentBriefings(limit);
  response.json({
    history: briefings.map((briefing) => ({
      date: briefing.date,
      dataAsOf: briefing.dataAsOf,
      picks: briefing.picks.map((pick) => ({
        ticker: pick.ticker,
        rank: pick.rank,
        score: pick.score,
        price: pick.price,
        changePercent: pick.changePercent,
      })),
    })),
  });
});

app.post("/api/subscriptions", subscribeLimiter, async (request, response) => {
  const email =
    typeof request.body?.email === "string"
      ? request.body.email.trim().toLowerCase()
      : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    response.status(400).json({ error: "Enter a valid email address." });
    return;
  }
  if (!isEmailConfigured) {
    response.status(503).json({
      error:
        "Email delivery is not configured. Add BREVO_API_KEY and BREVO_FROM_EMAIL (or RESEND_API_KEY and RESEND_FROM_EMAIL) to the server environment.",
    });
    return;
  }

  const existing = await findSubscriber(email);
  if (existing?.active) {
    response.json({ message: "This address is already subscribed." });
    return;
  }

  const verificationToken = randomBytes(32).toString("hex");
  const unsubscribeToken = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await savePendingSubscriber(
    email,
    hashToken(verificationToken),
    hashToken(unsubscribeToken),
    expiresAt,
  );
  try {
    await sendVerificationEmail(email, verificationToken);
    response.status(202).json({
      message: "Check your inbox to confirm your daily briefing subscription.",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not send verification email.";
    response.status(502).json({ error: message });
  }
});

app.get("/api/subscriptions/verify", async (request, response) => {
  const token =
    typeof request.query.token === "string" ? request.query.token : "";
  if (!/^[a-f0-9]{64}$/.test(token)) {
    response
      .status(400)
      .type("html")
      .send(htmlPage("Link expired", "Request a new subscription confirmation."));
    return;
  }

  const tokenHash = hashToken(token);
  const subscriber = await findSubscriberByVerificationToken(tokenHash);
  if (!subscriber || !(await activateSubscriber(tokenHash))) {
    response
      .status(400)
      .type("html")
      .send(htmlPage("Link expired", "Request a new subscription confirmation."));
    return;
  }

  // Send the latest published briefing immediately upon confirmation
  let sentWelcomeBriefing = false;
  if (isEmailConfigured) {
    try {
      const latest = await getLatestBriefing();
      const briefingId = latest ? await getBriefingId(latest.date) : undefined;
      if (
        latest &&
        briefingId !== undefined &&
        (await beginDelivery(briefingId, subscriber.id))
      ) {
        try {
          await sendDailyBriefingEmail(
            subscriber.email,
            latest,
            subscriber.unsubscribe_token_hash,
          );
          await finishDelivery(briefingId, subscriber.id);
          sentWelcomeBriefing = true;
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : "Unknown email delivery error.";
          await finishDelivery(briefingId, subscriber.id, message);
          console.error(
            `Welcome briefing delivery failed for subscriber ${subscriber.id}: ${message}`,
          );
        }
      }
    } catch (error) {
      console.error(
        `Could not send welcome briefing for subscriber ${subscriber.id}:`,
        error,
      );
    }
  }

  const alertsUrl = `/api/subscriptions/alerts?token=${encodeURIComponent(subscriber.unsubscribe_token_hash)}`;
  const scheduleLabel = formatScheduleLabel(
    config.dailyCron,
    config.scheduleTimeZone,
  );
  const message = sentWelcomeBriefing
    ? `You are subscribed to one weekday morning Marketbrief email (around 8:00 AM ET). We just sent the latest briefing to your inbox, and the web app refreshes ${scheduleLabel}. Unsubscribe anytime using the link in any email.<br><br><a href="${alertsUrl}" style="display:inline-block;padding:10px 16px;background:#2f765d;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700">Set up your watchlist alerts →</a>`
    : `You are subscribed to one weekday morning Marketbrief email (around 8:00 AM ET). The web app refreshes ${scheduleLabel}, and you can unsubscribe anytime using the link in any email.<br><br><a href="${alertsUrl}" style="display:inline-block;padding:10px 16px;background:#2f765d;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:700">Set up your watchlist alerts →</a>`;

  response
    .type("html")
    .send(htmlPage("Subscription confirmed", message));
});

app.get("/api/subscriptions/alerts", async (request, response) => {
  const token =
    typeof request.query.token === "string" ? request.query.token : "";
  if (!/^[a-f0-9]{64}$/.test(token)) {
    response
      .status(400)
      .type("html")
      .send(htmlPage("Invalid link", "This watchlist alerts link is invalid."));
    return;
  }
  const subscriber = await getSubscriberByUnsubscribeToken(token);
  if (!subscriber) {
    response
      .status(404)
      .type("html")
      .send(htmlPage("Link not found", "We could not find a subscriber matching this link."));
    return;
  }
  if (request.accepts(["html", "json"]) === "json") {
    response.json({
      email: subscriber.email,
      watchedTickers: subscriber.watchedTickers,
    });
    return;
  }
  const value = subscriber.watchedTickers.join(", ");
  response.type("html").send(`<!doctype html>
    <html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <title>Watchlist Alerts · Marketbrief</title>
    <body style="font:15px -apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;background:#f4f6f3;color:#1b2824;margin:0;padding:32px 16px">
      <div style="max-width:520px;margin:6vh auto;background:#ffffff;border:1px solid #e6ebe5;border-radius:12px;padding:28px">
        <p style="margin:0 0 8px;color:#2f765d;font-size:11px;font-weight:700;letter-spacing:1.2px">MARKETBRIEF</p>
        <h1 style="margin:0 0 8px;font-size:22px;letter-spacing:-0.4px">Smart watchlist email alerts</h1>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#526359">
          Choose up to 15 U.S. stock tickers to highlight at the top of your morning briefing whenever they make the shortlist, show up in the screen, or move ±3% or more.
        </p>
        <form method="post" action="/api/subscriptions/alerts">
          <input type="hidden" name="token" value="${token}">
          <label for="tickers" style="display:block;font-size:12px;font-weight:700;margin-bottom:6px;color:#2c3e34">Watched tickers (comma-separated)</label>
          <input id="tickers" name="tickers" type="text" value="${value}" placeholder="e.g. AAPL, NVDA, MSFT, TSLA" style="width:100%;box-sizing:border-box;padding:12px;border:1px solid #cdd6cf;border-radius:8px;font-size:16px;margin-bottom:14px">
          <button type="submit" style="padding:12px 20px;background:#2f765d;color:#ffffff;border:0;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer">Save watchlist alerts</button>
        </form>
        <p style="margin:18px 0 0;font-size:12px;color:#7a887f">
          Signed in via your private email link for <strong>${subscriber.email.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch)}</strong> · <a href="${config.appBaseUrl}" style="color:#2f765d">Return to Marketbrief</a>
        </p>
      </div>
    </body></html>`);
});

app.post("/api/subscriptions/alerts", async (request, response) => {
  const token = typeof request.body?.token === "string" ? request.body.token : "";
  if (!/^[a-f0-9]{64}$/.test(token)) {
    response.status(400).json({ error: "Invalid link token." });
    return;
  }
  const rawTickers: string[] = Array.isArray(request.body?.tickers)
    ? request.body.tickers.filter((item: unknown): item is string => typeof item === "string")
    : typeof request.body?.tickers === "string"
      ? request.body.tickers.split(/[\s,;]+/)
      : [];
  const normalized = [
    ...new Set(
      rawTickers
        .map((ticker) => ticker.trim().toUpperCase())
        .filter((ticker) => /^[A-Z.]{1,10}$/.test(ticker)),
    ),
  ].slice(0, 15);

  const updated = await updateSubscriberWatchlist(token, normalized);
  if (!updated) {
    if (request.accepts(["html", "json"]) === "json") {
      response.status(404).json({ error: "Subscriber not found." });
      return;
    }
    response
      .status(404)
      .type("html")
      .send(htmlPage("Link not found", "We could not find a subscriber matching this link."));
    return;
  }

  if (request.accepts(["html", "json"]) === "json") {
    response.json({ watchedTickers: normalized });
    return;
  }

  const summary =
    normalized.length > 0
      ? `Saved ${normalized.length} watched ticker${normalized.length === 1 ? "" : "s"}: <strong>${normalized.join(", ")}</strong>. Your next morning briefing will highlight them whenever they rank, appear in the screen, or move sharply.`
      : "Your watchlist alerts are cleared. You will continue receiving the standard daily briefing.";
  response
    .type("html")
    .send(
      htmlPage(
        "Watchlist alerts updated",
        `${summary} <br><br><a href="/api/subscriptions/alerts?token=${encodeURIComponent(token)}">Edit watchlist alerts</a>`,
      ),
    );
});

app.get("/api/subscriptions/unsubscribe", (request, response) => {
  const token =
    typeof request.query.token === "string" ? request.query.token : "";
  if (!/^[a-f0-9]{64}$/.test(token)) {
    response.status(400).type("html").send(htmlPage("Invalid link", "This link is invalid."));
    return;
  }
  response.type("html").send(`<!doctype html>
    <html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <title>Unsubscribe</title><body style="font:16px system-ui;max-width:600px;margin:12vh auto;padding:24px;color:#24342b">
      <h1>Unsubscribe from Marketbrief?</h1>
      <p>Confirm below to stop daily briefing emails.</p>
      <form method="post" action="/api/subscriptions/unsubscribe">
        <input type="hidden" name="token" value="${token}">
        <button style="padding:12px 18px">Confirm unsubscribe</button>
      </form>
    </body></html>`);
});

app.post("/api/subscriptions/unsubscribe", async (request, response) => {
  const token = typeof request.body?.token === "string" ? request.body.token : "";
  if (
    !/^[a-f0-9]{64}$/.test(token) ||
    !(await deactivateSubscriber(token))
  ) {
    response
      .status(400)
      .type("html")
      .send(htmlPage("Link expired", "This address is already unsubscribed or the link is invalid."));
    return;
  }
  response
    .type("html")
    .send(htmlPage("Unsubscribed", "You will no longer receive daily Marketbrief emails."));
});

app.get("/api/cron/daily", async (request, response) => {
  const authorization = request.get("authorization") ?? "";
  const suppliedKey = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";
  if (!config.cronSecret || !safeEqual(suppliedKey, config.cronSecret)) {
    response.status(404).json({ error: "Not found." });
    return;
  }
  const closedReason = getMarketClosedReason(new Date(), config.scheduleTimeZone);
  if (closedReason) {
    console.info(`Scheduled briefing skipped: U.S. market closed (${closedReason}).`);
    response.json({
      skipped: true,
      reason:
        closedReason === "holiday"
          ? "U.S. market holiday"
          : "Weekend (market closed)",
    });
    return;
  }
  try {
    response.json(await runDailyBriefing());
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Scheduled briefing failed.";
    console.error(`Scheduled briefing run failed: ${message}`);
    response.status(502).json({ error: message });
  }
});

app.get("/api/admin/session", (request: Request, response: Response) => {
  response.json({
    authenticated: isAdminAuthenticated(request),
    configured: getAdminSecret().length > 0,
  });
});

app.post(
  "/api/admin/login",
  adminLoginLimiter,
  (request: Request, response: Response) => {
    const secret = getAdminSecret();
    if (!secret) {
      response
        .status(503)
        .json({ error: "Admin access is not configured on this server." });
      return;
    }
    const password =
      typeof request.body?.password === "string"
        ? request.body.password.trim()
        : "";
    if (!password || !safeEqual(password, secret)) {
      response.status(401).json({ error: "Invalid password." });
      return;
    }
    setAdminCookie(response, signAdminSession(secret));
    response.json({ authenticated: true });
  },
);

app.post("/api/admin/logout", (_request: Request, response: Response) => {
  clearAdminCookie(response);
  response.json({ authenticated: false });
});

app.get("/api/admin/ai-logs", async (request: Request, response: Response) => {
  if (!isAdminAuthenticated(request)) {
    response.status(401).json({ error: "Unauthorized." });
    return;
  }
  const rows = await listAiLogs(200);
  const okCount = rows.filter((r) => r.status === "ok").length;
  const errorCount = rows.filter((r) => r.status === "error").length;
  const sentimentCount = rows.filter((r) => r.feature === "sentiment").length;
  const askCount = rows.filter((r) => r.feature === "ask").length;
  const avgLatencyMs =
    rows.length > 0
      ? Math.round(rows.reduce((sum, r) => sum + r.latency_ms, 0) / rows.length)
      : 0;
  const totalTokens = rows.reduce(
    (sum, r) => sum + (r.input_tokens ?? 0) + (r.output_tokens ?? 0),
    0,
  );
  response.json({
    logs: rows,
    summary: {
      total: rows.length,
      ok: okCount,
      errors: errorCount,
      sentiment: sentimentCount,
      ask: askCount,
      avgLatencyMs,
      totalTokens,
      retentionDays: 14,
    },
  });
});

app.get("/api/admin/subscribers", async (request: Request, response: Response) => {
  if (!isAdminAuthenticated(request)) {
    response.status(401).json({ error: "Unauthorized." });
    return;
  }
  const rows = await listAllSubscribers();
  const activeCount = rows.filter((r) => r.active === 1).length;
  const pendingCount = rows.filter((r) => r.active === 0 && !r.verified_at).length;
  const inactiveCount = rows.filter((r) => r.active === 0 && Boolean(r.verified_at)).length;
  const totalSent = rows.reduce((sum, r) => sum + r.sent_count, 0);
  response.json({
    subscribers: rows,
    summary: {
      total: rows.length,
      active: activeCount,
      pending: pendingCount,
      unsubscribed: inactiveCount,
      totalSent,
    },
  });
});

app.post("/api/admin/subscribers", async (request: Request, response: Response) => {
  if (!isAdminAuthenticated(request)) {
    response.status(401).json({ error: "Unauthorized." });
    return;
  }
  const email =
    typeof request.body?.email === "string"
      ? request.body.email.trim().toLowerCase()
      : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    response.status(400).json({ error: "Enter a valid email address." });
    return;
  }
  const unsubscribeToken = randomBytes(32).toString("hex");
  await addActiveSubscriber(email, hashToken(unsubscribeToken));
  response.status(201).json({ message: `${email} added as an active subscriber.` });
});

app.patch("/api/admin/subscribers", async (request: Request, response: Response) => {
  if (!isAdminAuthenticated(request)) {
    response.status(401).json({ error: "Unauthorized." });
    return;
  }
  const id = Number(request.body?.id);
  const action =
    typeof request.body?.action === "string" ? request.body.action : "";
  if (!Number.isInteger(id) || id <= 0) {
    response.status(400).json({ error: "Invalid subscriber ID." });
    return;
  }
  if (action !== "activate" && action !== "deactivate") {
    response.status(400).json({ error: "Invalid action." });
    return;
  }
  const updated = await setSubscriberActive(id, action === "activate");
  if (!updated) {
    response.status(404).json({ error: "Subscriber not found." });
    return;
  }
  response.json({
    message:
      action === "activate"
        ? "Subscriber activated."
        : "Subscriber paused/deactivated.",
  });
});

app.delete("/api/admin/subscribers", async (request: Request, response: Response) => {
  if (!isAdminAuthenticated(request)) {
    response.status(401).json({ error: "Unauthorized." });
    return;
  }
  const id = Number(request.body?.id);
  if (!Number.isInteger(id) || id <= 0) {
    response.status(400).json({ error: "Invalid subscriber ID." });
    return;
  }
  const deleted = await deleteSubscriber(id);
  if (!deleted) {
    response.status(404).json({ error: "Subscriber not found." });
    return;
  }
  response.json({ message: "Subscriber deleted." });
});

app.post("/api/admin/run", async (request: Request, response: Response) => {
  if (!isAdminAuthenticated(request)) {
    response.status(404).json({ error: "Not found." });
    return;
  }
  try {
    const result = await runDailyBriefing();
    response.json(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Daily briefing run failed.";
    console.error(`Manual briefing run failed: ${message}`);
    response.status(502).json({ error: message });
  }
});

export default app;
