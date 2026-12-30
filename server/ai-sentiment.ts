import { config, isAiConfigured } from "./config.js";
import { saveAiLog } from "./db.js";
import { clampScore } from "./methodology.js";
import type { MarketNews, StockPick } from "./types.js";

export interface AiHeadlineSentiment {
  ticker: string;
  sentimentScore: number; // 10..90 (50 neutral)
  tone: StockPick["newsTone"];
  thesis: string | null;
  positiveDrivers: string[];
  riskDrivers: string[];
  keyRiskHeadline: string | null;
}

const VALID_TONES = new Set<StockPick["newsTone"]>([
  "positive",
  "mixed",
  "negative",
  "neutral",
]);

function cleanStringList(value: unknown, max = 4): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, max);
}

/**
 * Classifies headline sentiment contextually for all candidates in a single
 * batched Gemini request. Handles negation, synonyms, and nuanced risk terms.
 * Returns an empty Map if AI is unconfigured or fails (caller falls back to keywords).
 */
export async function analyzeHeadlineSentimentsWithGemini(
  candidates: Array<{ ticker: string; articles: MarketNews[] }>,
): Promise<Map<string, AiHeadlineSentiment>> {
  const resultMap = new Map<string, AiHeadlineSentiment>();
  if (!isAiConfigured || candidates.length === 0) return resultMap;

  const payload = candidates.map((candidate) => ({
    ticker: candidate.ticker,
    headlines: candidate.articles.slice(0, 6).map((article) => ({
      headline: article.headline.slice(0, 160),
      summary: article.summary.slice(0, 140),
    })),
  }));

  const systemInstruction = [
    "You are a financial news sentiment classifier.",
    "For each ticker, evaluate its recent headlines and summaries together using real reading comprehension.",
    "Correctly handle negation (e.g. 'no growth expected' is negative), analyst framing, tariffs, legal risk, guidance cuts/raises, and synonyms.",
    "Return ONLY valid JSON matching this exact structure:",
    '{"results":[{"ticker":"AAPL","sentimentScore":65,"tone":"positive","thesis":"One concise sentence summarizing what is driving the stock today.","positiveDrivers":["strong demand"],"riskDrivers":["tariff concerns"],"keyRiskHeadline":"exact headline or null"}]}',
    "Rules:",
    "- sentimentScore must be an integer from 10 (strongly negative) to 90 (strongly positive), with 50 neutral.",
    "- tone must be one of: positive, mixed, negative, neutral.",
    "- thesis: 1 crisp sentence (max 160 chars) grounded strictly in the provided headlines explaining what is driving the stock today. No buy/sell advice.",
    "- positiveDrivers and riskDrivers: up to 4 short factual phrases grounded ONLY in the given text.",
    "- keyRiskHeadline: copy the single most concerning headline verbatim, or null if none.",
  ].join("\n");

  const startedAt = Date.now();
  const inputPreview = JSON.stringify(payload, null, 2);

  try {
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.geminiModel)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
    const requestBody = JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [
        {
          role: "user",
          parts: [{ text: JSON.stringify(payload) }],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
      },
    });

    let response: Response | undefined;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      response = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: requestBody,
        signal: AbortSignal.timeout(25_000),
      });
      if (
        (response.status === 503 || response.status === 429) &&
        attempt === 0
      ) {
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      let errorMessage = response ? `HTTP ${response.status}` : "No response";
      if (response) {
        try {
          const errData = (await response.json()) as {
            error?: { message?: string };
          };
          if (errData?.error?.message) {
            errorMessage = `HTTP ${response.status}: ${errData.error.message}`;
          }
        } catch {
          // Keep HTTP status fallback
        }
      }
      console.warn(
        `Gemini sentiment request failed (${errorMessage}); falling back to keyword tone.`,
      );
      await saveAiLog({
        feature: "sentiment",
        model: config.geminiModel,
        status: "error",
        latencyMs: Date.now() - startedAt,
        inputPreview,
        outputPreview: "",
        errorMessage,
      });
      return resultMap;
    }

    const body = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
        finishReason?: string;
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
      };
    };
    const rawText =
      body.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim() ?? "";

    if (!rawText) {
      await saveAiLog({
        feature: "sentiment",
        model: config.geminiModel,
        status: "error",
        latencyMs: Date.now() - startedAt,
        inputTokens: body.usageMetadata?.promptTokenCount ?? null,
        outputTokens: body.usageMetadata?.candidatesTokenCount ?? null,
        inputPreview,
        outputPreview: "",
        errorMessage: "Empty response from AI model.",
      });
      return resultMap;
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/, "")
      .replace(/,\s*([}\]])/g, "$1")
      .trim();

    let parsed: {
      results?: Array<{
        ticker?: unknown;
        sentimentScore?: unknown;
        tone?: unknown;
        thesis?: unknown;
        positiveDrivers?: unknown;
        riskDrivers?: unknown;
        keyRiskHeadline?: unknown;
      }>;
    };
    try {
      parsed = JSON.parse(cleaned) as typeof parsed;
    } catch (parseError) {
      const reason = body.candidates?.[0]?.finishReason;
      const detail =
        parseError instanceof Error ? parseError.message : "Invalid JSON";
      const errorMessage = reason
        ? `${detail} (finishReason: ${reason})`
        : detail;
      console.warn(
        `Gemini sentiment JSON parse failed (${errorMessage}); falling back to keyword tone.`,
      );
      await saveAiLog({
        feature: "sentiment",
        model: config.geminiModel,
        status: "error",
        latencyMs: Date.now() - startedAt,
        inputTokens: body.usageMetadata?.promptTokenCount ?? null,
        outputTokens: body.usageMetadata?.candidatesTokenCount ?? null,
        inputPreview,
        outputPreview: rawText,
        errorMessage,
      });
      return resultMap;
    }

    if (!Array.isArray(parsed?.results)) {
      await saveAiLog({
        feature: "sentiment",
        model: config.geminiModel,
        status: "error",
        latencyMs: Date.now() - startedAt,
        inputTokens: body.usageMetadata?.promptTokenCount ?? null,
        outputTokens: body.usageMetadata?.candidatesTokenCount ?? null,
        inputPreview,
        outputPreview: rawText,
        errorMessage: "Response JSON missing results array.",
      });
      return resultMap;
    }

    await saveAiLog({
      feature: "sentiment",
      model: config.geminiModel,
      status: "ok",
      latencyMs: Date.now() - startedAt,
      inputTokens: body.usageMetadata?.promptTokenCount ?? null,
      outputTokens: body.usageMetadata?.candidatesTokenCount ?? null,
      inputPreview,
      outputPreview: JSON.stringify(parsed, null, 2),
    });

    for (const item of parsed.results) {
      if (typeof item.ticker !== "string") continue;
      const ticker = item.ticker.trim().toUpperCase();
      if (typeof item.sentimentScore !== "number" || !Number.isFinite(item.sentimentScore)) {
        continue;
      }
      const sentimentScore = Math.round(clampScore(item.sentimentScore, 10, 90));
      const tone: StockPick["newsTone"] =
        typeof item.tone === "string" &&
        VALID_TONES.has(item.tone as StockPick["newsTone"])
          ? (item.tone as StockPick["newsTone"])
          : sentimentScore >= 58
            ? "positive"
            : sentimentScore <= 42
              ? "negative"
              : "mixed";

      resultMap.set(ticker, {
        ticker,
        sentimentScore,
        tone,
        thesis:
          typeof item.thesis === "string" && item.thesis.trim().length > 0
            ? item.thesis.trim().slice(0, 180)
            : null,
        positiveDrivers: cleanStringList(item.positiveDrivers),
        riskDrivers: cleanStringList(item.riskDrivers),
        keyRiskHeadline:
          typeof item.keyRiskHeadline === "string" &&
          item.keyRiskHeadline.trim().length > 0
            ? item.keyRiskHeadline.trim().slice(0, 140)
            : null,
      });
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown AI sentiment error.";
    console.warn(
      `Gemini sentiment parsing failed (${message}); falling back to keyword tone.`,
    );
    await saveAiLog({
      feature: "sentiment",
      model: config.geminiModel,
      status: "error",
      latencyMs: Date.now() - startedAt,
      inputPreview,
      outputPreview: "",
      errorMessage: message,
    });
  }

  return resultMap;
}
