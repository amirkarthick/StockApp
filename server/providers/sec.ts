import { config } from "../config.js";
import type { SecFiling } from "../types.js";

const SEC_HEADERS = {
  "User-Agent": `Marketbrief/1.0 (${config.brevoFromEmail || "research@marketbrief.app"})`,
  Accept: "application/json",
};

const TARGET_FORMS = new Set(["10-K", "10-Q", "8-K"]);

const FORM_LABELS: Record<string, string> = {
  "10-K": "Annual report",
  "10-Q": "Quarterly report",
  "8-K": "Current event",
};

let tickerMapCache: {
  expiresAt: number;
  map: Map<string, string>;
} | null = null;

const filingsCache = new Map<
  string,
  { expiresAt: number; filings: SecFiling[] }
>();

async function getCikForTicker(ticker: string): Promise<string | null> {
  const normalized = ticker.trim().toUpperCase().replace(/\./g, "-");
  const now = Date.now();
  if (!tickerMapCache || tickerMapCache.expiresAt <= now) {
    const response = await fetch("https://www.sec.gov/files/company_tickers.json", {
      headers: SEC_HEADERS,
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return null;
    const raw = (await response.json()) as Record<
      string,
      { cik_str?: number; ticker?: string }
    >;
    const map = new Map<string, string>();
    for (const entry of Object.values(raw)) {
      if (typeof entry.ticker === "string" && typeof entry.cik_str === "number") {
        map.set(
          entry.ticker.toUpperCase().replace(/\./g, "-"),
          String(entry.cik_str).padStart(10, "0"),
        );
      }
    }
    tickerMapCache = {
      expiresAt: now + 24 * 60 * 60 * 1000,
      map,
    };
  }
  return tickerMapCache.map.get(normalized) ?? null;
}

export async function getRecentSecFilings(
  ticker: string,
  limit = 6,
): Promise<SecFiling[]> {
  const normalized = ticker.trim().toUpperCase();
  const cached = filingsCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.filings;
  }

  try {
    const cik = await getCikForTicker(normalized);
    if (!cik) return [];

    const response = await fetch(
      `https://data.sec.gov/submissions/CIK${cik}.json`,
      {
        headers: SEC_HEADERS,
        signal: AbortSignal.timeout(12_000),
      },
    );
    if (!response.ok) return [];

    const data = (await response.json()) as {
      filings?: {
        recent?: {
          form?: string[];
          filingDate?: string[];
          reportDate?: string[];
          accessionNumber?: string[];
          primaryDocument?: string[];
          primaryDocDescription?: string[];
        };
      };
    };

    const recent = data?.filings?.recent;
    if (!recent || !Array.isArray(recent.form)) return [];

    const numericCik = String(Number(cik));
    const filings: SecFiling[] = [];
    for (let i = 0; i < recent.form.length && filings.length < limit; i += 1) {
      const form = recent.form[i] ?? "";
      if (!TARGET_FORMS.has(form)) continue;

      const accessionRaw = recent.accessionNumber?.[i] ?? "";
      const accessionClean = accessionRaw.replace(/-/g, "");
      const doc = recent.primaryDocument?.[i] ?? "";
      const filingDate = recent.filingDate?.[i] ?? "";
      const reportDate = recent.reportDate?.[i] || null;
      const desc = recent.primaryDocDescription?.[i]?.trim() || "";

      if (!accessionClean || !doc || !filingDate) continue;

      filings.push({
        form,
        label: FORM_LABELS[form] ?? form,
        filingDate,
        reportDate,
        description: desc || `${FORM_LABELS[form] ?? form} (${form})`,
        url: `https://www.sec.gov/Archives/edgar/data/${numericCik}/${accessionClean}/${doc}`,
      });
    }

    filingsCache.set(normalized, {
      expiresAt: Date.now() + 6 * 60 * 60 * 1000,
      filings,
    });
    return filings;
  } catch {
    // Non-critical enrichment; fail gracefully without breaking drawer
    return [];
  }
}
