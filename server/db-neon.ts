import { neon } from "@neondatabase/serverless";
import { config } from "./config.js";
import type { DailyBriefing } from "./types.js";

if (!config.databaseUrl) {
  throw new Error("DATABASE_URL is required for the Neon database.");
}

const sql = neon(config.databaseUrl);
let schemaPromise: Promise<void> | undefined;

async function ensureSchema(): Promise<void> {
  schemaPromise ??= (async () => {
    await sql.transaction((tx) => [
      tx`SELECT pg_advisory_xact_lock(hashtext('marketbrief.schema.v1'))`,
      tx`
        CREATE TABLE IF NOT EXISTS briefings (
          id SERIAL PRIMARY KEY,
          date TEXT NOT NULL UNIQUE,
          generated_at TEXT NOT NULL,
          data_as_of TEXT NOT NULL,
          payload_json TEXT NOT NULL
        )
      `,
      tx`
        CREATE TABLE IF NOT EXISTS briefing_runs (
          id SERIAL PRIMARY KEY,
          date TEXT NOT NULL,
          slot TEXT NOT NULL,
          generated_at TEXT NOT NULL,
          data_as_of TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          UNIQUE (date, slot)
        )
      `,
      tx`
        CREATE TABLE IF NOT EXISTS subscribers (
          id SERIAL PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          active INTEGER NOT NULL DEFAULT 0,
          verification_token_hash TEXT,
          verification_expires_at TEXT,
          unsubscribe_token_hash TEXT NOT NULL,
          watched_tickers TEXT NOT NULL DEFAULT '[]',
          created_at TEXT NOT NULL,
          verified_at TEXT
        )
      `,
      tx`
        ALTER TABLE subscribers
        ADD COLUMN IF NOT EXISTS watched_tickers TEXT NOT NULL DEFAULT '[]'
      `,
      tx`
        CREATE TABLE IF NOT EXISTS deliveries (
          id SERIAL PRIMARY KEY,
          briefing_id INTEGER NOT NULL REFERENCES briefings(id),
          subscriber_id INTEGER NOT NULL REFERENCES subscribers(id),
          status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
          attempted_at TEXT NOT NULL,
          sent_at TEXT,
          error TEXT,
          UNIQUE (briefing_id, subscriber_id)
        )
      `,
      tx`
        CREATE TABLE IF NOT EXISTS ai_logs (
          id SERIAL PRIMARY KEY,
          created_at TEXT NOT NULL,
          feature TEXT NOT NULL CHECK (feature IN ('sentiment', 'ask')),
          model TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('ok', 'error')),
          latency_ms INTEGER NOT NULL,
          input_tokens INTEGER,
          output_tokens INTEGER,
          input_preview TEXT NOT NULL,
          output_preview TEXT NOT NULL,
          error_message TEXT
        )
      `,
      tx`
        CREATE INDEX IF NOT EXISTS idx_ai_logs_created_at ON ai_logs(created_at)
      `,
    ]);
  })();
  try {
    await schemaPromise;
  } catch (error) {
    schemaPromise = undefined;
    throw error;
  }
}

export type BriefingRunSlot = "morning" | "midday" | "evening";

export interface BriefingRun {
  slot: BriefingRunSlot;
  generatedAt: string;
  dataAsOf: string;
  briefing: DailyBriefing;
}

function getRunSlot(isoTimestamp: string): BriefingRunSlot {
  const date = new Date(isoTimestamp);
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: config.scheduleTimeZone,
    hour: "2-digit",
    hour12: false,
  }).format(Number.isNaN(date.getTime()) ? new Date() : date);
  const hour = Number(hourStr);
  if (hour < 12) return "morning";
  if (hour < 17) return "midday";
  return "evening";
}

export async function saveBriefing(briefing: DailyBriefing): Promise<void> {
  await ensureSchema();
  const payload = JSON.stringify(briefing);
  const slot = getRunSlot(briefing.generatedAt);
  await sql`
    INSERT INTO briefings (date, generated_at, data_as_of, payload_json)
    VALUES (${briefing.date}, ${briefing.generatedAt}, ${briefing.dataAsOf}, ${payload})
    ON CONFLICT (date) DO UPDATE SET
      generated_at = EXCLUDED.generated_at,
      data_as_of = EXCLUDED.data_as_of,
      payload_json = EXCLUDED.payload_json
  `;
  await sql`
    INSERT INTO briefing_runs (date, slot, generated_at, data_as_of, payload_json)
    VALUES (${briefing.date}, ${slot}, ${briefing.generatedAt}, ${briefing.dataAsOf}, ${payload})
    ON CONFLICT (date, slot) DO UPDATE SET
      generated_at = EXCLUDED.generated_at,
      data_as_of = EXCLUDED.data_as_of,
      payload_json = EXCLUDED.payload_json
  `;
}

export async function getBriefingRunsByDate(
  date: string,
): Promise<BriefingRun[]> {
  await ensureSchema();
  const rows = await sql`
    SELECT slot, generated_at, data_as_of, payload_json
    FROM briefing_runs
    WHERE date = ${date}
    ORDER BY generated_at ASC
  `;
  return rows.map((row) => ({
    slot: String(row.slot) as BriefingRunSlot,
    generatedAt: String(row.generated_at),
    dataAsOf: String(row.data_as_of),
    briefing: JSON.parse(String(row.payload_json)) as DailyBriefing,
  }));
}

export async function getLatestBriefing(): Promise<DailyBriefing | null> {
  await ensureSchema();
  const rows = await sql`
    SELECT payload_json FROM briefings ORDER BY date DESC LIMIT 1
  `;
  const payload = rows[0]?.payload_json;
  return typeof payload === "string" ? (JSON.parse(payload) as DailyBriefing) : null;
}

export async function getRecentBriefings(limit = 14): Promise<DailyBriefing[]> {
  await ensureSchema();
  const safeLimit = Math.max(1, Math.min(30, Math.floor(limit)));
  const rows = await sql`
    SELECT payload_json FROM briefings ORDER BY date DESC LIMIT ${safeLimit}
  `;
  return rows
    .map((row) => row.payload_json)
    .filter((payload): payload is string => typeof payload === "string")
    .map((payload) => JSON.parse(payload) as DailyBriefing);
}

export async function listBriefingDates(limit = 120): Promise<string[]> {
  await ensureSchema();
  const safeLimit = Math.max(1, Math.min(366, Math.floor(limit)));
  const rows = await sql`
    SELECT date FROM briefings ORDER BY date DESC LIMIT ${safeLimit}
  `;
  return rows.map((row) => String(row.date));
}

export async function getBriefingByDate(
  date: string,
): Promise<DailyBriefing | null> {
  await ensureSchema();
  const rows = await sql`
    SELECT payload_json FROM briefings WHERE date = ${date} LIMIT 1
  `;
  const payload = rows[0]?.payload_json;
  return typeof payload === "string" ? (JSON.parse(payload) as DailyBriefing) : null;
}

export async function getBriefingsByMonth(
  month: string,
): Promise<DailyBriefing[]> {
  await ensureSchema();
  const pattern = `${month}-%`;
  const rows = await sql`
    SELECT payload_json FROM briefings WHERE date LIKE ${pattern} ORDER BY date ASC
  `;
  return rows
    .map((row) => row.payload_json)
    .filter((payload): payload is string => typeof payload === "string")
    .map((payload) => JSON.parse(payload) as DailyBriefing);
}

export async function getBriefingsSince(
  sinceDate: string,
  limit = 366,
): Promise<DailyBriefing[]> {
  await ensureSchema();
  const safeLimit = Math.max(1, Math.min(400, Math.floor(limit)));
  const rows = await sql`
    SELECT payload_json FROM briefings WHERE date >= ${sinceDate} ORDER BY date ASC LIMIT ${safeLimit}
  `;
  return rows
    .map((row) => row.payload_json)
    .filter((payload): payload is string => typeof payload === "string")
    .map((payload) => JSON.parse(payload) as DailyBriefing);
}

export async function getBriefingId(date: string): Promise<number | undefined> {
  await ensureSchema();
  const rows = await sql`SELECT id FROM briefings WHERE date = ${date}`;
  return rows[0] ? Number(rows[0].id) : undefined;
}

export async function findSubscriber(email: string): Promise<
  | {
      id: number;
      email: string;
      active: number;
      unsubscribe_token_hash: string;
    }
  | undefined
> {
  await ensureSchema();
  const rows = await sql`
    SELECT id, email, active, unsubscribe_token_hash
    FROM subscribers WHERE email = ${email}
  `;
  const row = rows[0];
  return row
    ? {
        id: Number(row.id),
        email: String(row.email),
        active: Number(row.active),
        unsubscribe_token_hash: String(row.unsubscribe_token_hash),
      }
    : undefined;
}

export async function savePendingSubscriber(
  email: string,
  verificationTokenHash: string,
  unsubscribeTokenHash: string,
  expiresAt: string,
): Promise<void> {
  await ensureSchema();
  await sql`
    INSERT INTO subscribers
      (email, active, verification_token_hash, verification_expires_at,
       unsubscribe_token_hash, created_at)
    VALUES
      (${email}, 0, ${verificationTokenHash}, ${expiresAt},
       ${unsubscribeTokenHash}, ${new Date().toISOString()})
    ON CONFLICT (email) DO UPDATE SET
      verification_token_hash = EXCLUDED.verification_token_hash,
      verification_expires_at = EXCLUDED.verification_expires_at,
      unsubscribe_token_hash = EXCLUDED.unsubscribe_token_hash
    WHERE subscribers.active = 0
  `;
}

export async function findSubscriberByVerificationToken(
  tokenHash: string,
): Promise<
  | {
      id: number;
      email: string;
      unsubscribe_token_hash: string;
    }
  | undefined
> {
  await ensureSchema();
  const rows = await sql`
    SELECT id, email, unsubscribe_token_hash
    FROM subscribers
    WHERE verification_token_hash = ${tokenHash}
      AND verification_expires_at > ${new Date().toISOString()}
      AND active = 0
  `;
  const row = rows[0];
  return row
    ? {
        id: Number(row.id),
        email: String(row.email),
        unsubscribe_token_hash: String(row.unsubscribe_token_hash),
      }
    : undefined;
}

export async function activateSubscriber(tokenHash: string): Promise<boolean> {
  await ensureSchema();
  const rows = await sql`
    UPDATE subscribers
    SET active = 1, verification_token_hash = NULL,
        verification_expires_at = NULL, verified_at = ${new Date().toISOString()}
    WHERE verification_token_hash = ${tokenHash}
      AND verification_expires_at > ${new Date().toISOString()}
      AND active = 0
    RETURNING id
  `;
  return rows.length === 1;
}

export async function deactivateSubscriber(tokenHash: string): Promise<boolean> {
  await ensureSchema();
  const rows = await sql`
    UPDATE subscribers
    SET active = 0
    WHERE unsubscribe_token_hash = ${tokenHash} AND active = 1
    RETURNING id
  `;
  return rows.length === 1;
}

function parseWatchedTickers(raw: unknown): string[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [
      ...new Set(
        parsed
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim().toUpperCase())
          .filter((item) => /^[A-Z.]{1,10}$/.test(item)),
      ),
    ].slice(0, 15);
  } catch {
    return [];
  }
}

export async function getActiveSubscribers(): Promise<
  Array<{
    id: number;
    email: string;
    unsubscribe_token_hash: string;
    watchedTickers: string[];
  }>
> {
  await ensureSchema();
  const rows = await sql`
    SELECT id, email, unsubscribe_token_hash, watched_tickers
    FROM subscribers WHERE active = 1 ORDER BY id
  `;
  return rows.map((row) => ({
    id: Number(row.id),
    email: String(row.email),
    unsubscribe_token_hash: String(row.unsubscribe_token_hash),
    watchedTickers: parseWatchedTickers(row.watched_tickers),
  }));
}

export async function getSubscriberByUnsubscribeToken(
  tokenHash: string,
): Promise<
  | {
      id: number;
      email: string;
      active: number;
      watchedTickers: string[];
    }
  | undefined
> {
  await ensureSchema();
  const rows = await sql`
    SELECT id, email, active, watched_tickers
    FROM subscribers WHERE unsubscribe_token_hash = ${tokenHash} LIMIT 1
  `;
  const row = rows[0];
  return row
    ? {
        id: Number(row.id),
        email: String(row.email),
        active: Number(row.active),
        watchedTickers: parseWatchedTickers(row.watched_tickers),
      }
    : undefined;
}

export async function updateSubscriberWatchlist(
  tokenHash: string,
  tickers: string[],
): Promise<boolean> {
  await ensureSchema();
  const normalized = [
    ...new Set(
      tickers
        .map((ticker) => ticker.trim().toUpperCase())
        .filter((ticker) => /^[A-Z.]{1,10}$/.test(ticker)),
    ),
  ].slice(0, 15);
  const rows = await sql`
    UPDATE subscribers
    SET watched_tickers = ${JSON.stringify(normalized)}
    WHERE unsubscribe_token_hash = ${tokenHash}
    RETURNING id
  `;
  return rows.length === 1;
}

export interface AdminSubscriberRow {
  id: number;
  email: string;
  active: number;
  created_at: string;
  verified_at: string | null;
  sent_count: number;
  failed_count: number;
  last_sent_at: string | null;
}

export async function listAllSubscribers(): Promise<AdminSubscriberRow[]> {
  await ensureSchema();
  const rows = await sql`
    SELECT
      s.id,
      s.email,
      s.active,
      s.created_at,
      s.verified_at,
      COALESCE(SUM(CASE WHEN d.status = 'sent' THEN 1 ELSE 0 END), 0) AS sent_count,
      COALESCE(SUM(CASE WHEN d.status = 'failed' THEN 1 ELSE 0 END), 0) AS failed_count,
      MAX(d.sent_at) AS last_sent_at
    FROM subscribers s
    LEFT JOIN deliveries d ON d.subscriber_id = s.id
    GROUP BY s.id
    ORDER BY s.created_at DESC
  `;
  return rows.map((row) => ({
    id: Number(row.id),
    email: String(row.email),
    active: Number(row.active),
    created_at: String(row.created_at),
    verified_at: row.verified_at ? String(row.verified_at) : null,
    sent_count: Number(row.sent_count ?? 0),
    failed_count: Number(row.failed_count ?? 0),
    last_sent_at: row.last_sent_at ? String(row.last_sent_at) : null,
  }));
}

export async function setSubscriberActive(
  id: number,
  active: boolean,
): Promise<boolean> {
  await ensureSchema();
  const rows = active
    ? await sql`
        UPDATE subscribers
        SET active = 1,
            verification_token_hash = NULL,
            verification_expires_at = NULL,
            verified_at = COALESCE(verified_at, ${new Date().toISOString()})
        WHERE id = ${id}
        RETURNING id
      `
    : await sql`
        UPDATE subscribers
        SET active = 0
        WHERE id = ${id}
        RETURNING id
      `;
  return rows.length === 1;
}

export async function addActiveSubscriber(
  email: string,
  unsubscribeTokenHash: string,
): Promise<boolean> {
  await ensureSchema();
  const now = new Date().toISOString();
  const rows = await sql`
    INSERT INTO subscribers
      (email, active, verification_token_hash, verification_expires_at,
       unsubscribe_token_hash, created_at, verified_at)
    VALUES
      (${email}, 1, NULL, NULL, ${unsubscribeTokenHash}, ${now}, ${now})
    ON CONFLICT (email) DO UPDATE SET
      active = 1,
      verification_token_hash = NULL,
      verification_expires_at = NULL,
      verified_at = COALESCE(subscribers.verified_at, EXCLUDED.verified_at)
    RETURNING id
  `;
  return rows.length === 1;
}

export async function deleteSubscriber(id: number): Promise<boolean> {
  await ensureSchema();
  await sql`DELETE FROM deliveries WHERE subscriber_id = ${id}`;
  const rows = await sql`DELETE FROM subscribers WHERE id = ${id} RETURNING id`;
  return rows.length === 1;
}

export async function beginDelivery(
  briefingId: number,
  subscriberId: number,
): Promise<boolean> {
  await ensureSchema();
  const now = new Date().toISOString();
  const staleAt = new Date(Date.now() - 30 * 60_000).toISOString();
  const rows = await sql`
    INSERT INTO deliveries (briefing_id, subscriber_id, status, attempted_at)
    VALUES (${briefingId}, ${subscriberId}, 'sending', ${now})
    ON CONFLICT (briefing_id, subscriber_id) DO UPDATE SET
      status = 'sending', attempted_at = EXCLUDED.attempted_at, error = NULL
    WHERE deliveries.status = 'failed'
       OR (deliveries.status = 'sending' AND deliveries.attempted_at < ${staleAt})
    RETURNING id
  `;
  return rows.length === 1;
}

export interface AiLogEntryInput {
  feature: "sentiment" | "ask";
  model: string;
  status: "ok" | "error";
  latencyMs: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  inputPreview: string;
  outputPreview: string;
  errorMessage?: string | null;
}

export interface AiLogRow {
  id: number;
  created_at: string;
  feature: "sentiment" | "ask";
  model: string;
  status: "ok" | "error";
  latency_ms: number;
  input_tokens: number | null;
  output_tokens: number | null;
  input_preview: string;
  output_preview: string;
  error_message: string | null;
}

const AI_LOG_RETENTION_DAYS = 14;
const AI_LOG_MAX_PREVIEW = 64_000;

function truncatePreview(value: string): string {
  if (value.length <= AI_LOG_MAX_PREVIEW) return value;
  return `${value.slice(0, AI_LOG_MAX_PREVIEW)}\n…[truncated ${value.length - AI_LOG_MAX_PREVIEW} chars]`;
}

export async function saveAiLog(entry: AiLogEntryInput): Promise<void> {
  await ensureSchema();
  const now = new Date().toISOString();
  const cutoff = new Date(
    Date.now() - AI_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  await sql`
    INSERT INTO ai_logs
      (created_at, feature, model, status, latency_ms, input_tokens, output_tokens,
       input_preview, output_preview, error_message)
    VALUES
      (${now}, ${entry.feature}, ${entry.model}, ${entry.status},
       ${Math.max(0, Math.round(entry.latencyMs))},
       ${entry.inputTokens ?? null}, ${entry.outputTokens ?? null},
       ${truncatePreview(entry.inputPreview)}, ${truncatePreview(entry.outputPreview)},
       ${entry.errorMessage ? entry.errorMessage.slice(0, 500) : null})
  `;
  await sql`DELETE FROM ai_logs WHERE created_at < ${cutoff}`;
}

export async function listAiLogs(limit = 200): Promise<AiLogRow[]> {
  await ensureSchema();
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const cutoff = new Date(
    Date.now() - AI_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  const rows = await sql`
    SELECT id, created_at, feature, model, status, latency_ms,
           input_tokens, output_tokens, input_preview, output_preview, error_message
    FROM ai_logs
    WHERE created_at >= ${cutoff}
    ORDER BY created_at DESC
    LIMIT ${safeLimit}
  `;
  return rows.map((row) => ({
    id: Number(row.id),
    created_at: String(row.created_at),
    feature: String(row.feature) as "sentiment" | "ask",
    model: String(row.model),
    status: String(row.status) as "ok" | "error",
    latency_ms: Number(row.latency_ms),
    input_tokens: row.input_tokens === null || row.input_tokens === undefined ? null : Number(row.input_tokens),
    output_tokens: row.output_tokens === null || row.output_tokens === undefined ? null : Number(row.output_tokens),
    input_preview: String(row.input_preview),
    output_preview: String(row.output_preview),
    error_message: row.error_message ? String(row.error_message) : null,
  }));
}

export async function finishDelivery(
  briefingId: number,
  subscriberId: number,
  error?: string,
): Promise<void> {
  await ensureSchema();
  const now = new Date().toISOString();
  await sql`
    UPDATE deliveries
    SET status = ${error ? "failed" : "sent"},
        attempted_at = ${now},
        sent_at = ${error ? null : now},
        error = ${error ?? null}
    WHERE briefing_id = ${briefingId} AND subscriber_id = ${subscriberId}
  `;
}
