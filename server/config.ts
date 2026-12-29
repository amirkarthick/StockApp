import "dotenv/config";
import { resolve } from "node:path";

const defaultUniverse = [
  "AAPL",
  "MSFT",
  "NVDA",
  "AMZN",
  "GOOGL",
  "META",
  "AVGO",
  "TSLA",
  "BRK.B",
  "JPM",
  "LLY",
  "WMT",
  "ORCL",
  "XOM",
  "V",
  "MA",
  "COST",
  "HD",
  "PG",
  "JNJ",
  "ABBV",
  "CRM",
  "AMD",
  "ADBE",
  "NFLX",
  "GE",
  "KO",
  "PEP",
  "CSCO",
  "UNH",
  "QCOM",
  "INTC",
  "GS",
  "BA",
  "CVX",
  "MRK",
  "IBM",
  "MCD",
  "CAT",
  "PLTR",
  "UBER",
  "PANW",
  "CRWD",
  "NOW",
  "INTU",
  "SHOP",
  "COIN",
  "BKNG",
  "TXN",
  "MU",
  "AMAT",
  "LRCX",
  "LIN",
  "HON",
  "LOW",
  "TMO",
  "DHR",
  "PFE",
  "AMGN",
  "NEE",
];

function getString(value: string | undefined, fallback: string): string {
  return value?.trim() || fallback;
}

export const config = {
  port: Number(process.env.PORT ?? 3001),
  host: getString(
    process.env.HOST,
    process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1",
  ),
  finnhubApiKey: process.env.FINNHUB_API_KEY?.trim() ?? "",
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? "",
  geminiModel: getString(process.env.GEMINI_MODEL, "gemini-3.5-flash-lite"),
  brevoApiKey: process.env.BREVO_API_KEY?.trim() ?? "",
  brevoFromEmail: process.env.BREVO_FROM_EMAIL?.trim() ?? "",
  brevoFromName: getString(process.env.BREVO_FROM_NAME, "Marketbrief"),
  resendApiKey: process.env.RESEND_API_KEY?.trim() ?? "",
  resendFromEmail: process.env.RESEND_FROM_EMAIL?.trim() ?? "",
  databaseUrl: process.env.DATABASE_URL?.trim() ?? "",
  appBaseUrl: getString(process.env.APP_BASE_URL, "http://localhost:5173").replace(
    /\/+$/,
    "",
  ),
  adminApiKey: process.env.ADMIN_API_KEY?.trim() ?? "",
  adminPassword: process.env.ADMIN_PASSWORD?.trim() ?? "",
  cronSecret: process.env.CRON_SECRET?.trim() ?? "",
  stockUniverse: getString(
    process.env.STOCK_UNIVERSE,
    defaultUniverse.join(","),
  )
    .split(",")
    .map((symbol) => symbol.trim().toUpperCase())
    .filter((symbol) => /^[A-Z.]{1,10}$/.test(symbol)),
  dailyCron: getString(process.env.DAILY_CRON, "0 8,13,18 * * 1-5"),
  scheduleTimeZone: getString(
    process.env.SCHEDULE_TIME_ZONE,
    "America/New_York",
  ),
  databasePath: resolve(
    getString(process.env.DATABASE_PATH, "./data/marketbrief.sqlite"),
  ),
};

export const isMarketConfigured = config.finnhubApiKey.length > 0;
export const isAiConfigured = config.geminiApiKey.length > 0;
export const isBrevoConfigured =
  config.brevoApiKey.length > 0 && config.brevoFromEmail.length > 0;
export const isResendConfigured =
  config.resendApiKey.length > 0 && config.resendFromEmail.length > 0;
export const isEmailConfigured = isBrevoConfigured || isResendConfigured;
