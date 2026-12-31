import Database from "better-sqlite3";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "./config.js";
import type { DailyBriefing } from "./types.js";

mkdirSync(dirname(config.databasePath), { recursive: true, mode: 0o700 });

const database = new Database(config.databasePath);
chmodSync(config.databasePath, 0o600);
database.pragma("journal_mode = WAL");
database.pragma("foreign_keys = ON");
database.exec(`
  CREATE TABLE IF NOT EXISTS briefings (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL UNIQUE,
    generated_at TEXT NOT NULL,
    data_as_of TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS briefing_runs (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL,
    slot TEXT NOT NULL,
    generated_at TEXT NOT NULL,
    data_as_of TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    UNIQUE (date, slot)
  );

  CREATE TABLE IF NOT EXISTS subscribers (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    active INTEGER NOT NULL DEFAULT 0,
    verification_token_hash TEXT,
    verification_expires_at TEXT,
    unsubscribe_token_hash TEXT NOT NULL,
    watched_tickers TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    verified_at TEXT
  );

  CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY,
    briefing_id INTEGER NOT NULL REFERENCES briefings(id),
    subscriber_id INTEGER NOT NULL REFERENCES subscribers(id),
    status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
    attempted_at TEXT NOT NULL,
    sent_at TEXT,
    error TEXT,
    UNIQUE (briefing_id, subscriber_id)
  );

  CREATE TABLE IF NOT EXISTS ai_logs (
    id INTEGER PRIMARY KEY,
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
  );
  CREATE INDEX IF NOT EXISTS idx_ai_logs_created_at ON ai_logs(created_at);
`);

// Safe migration for existing SQLite databases created before watched_tickers
const subscriberColumns = database
  .prepare("PRAGMA table_info(subscribers)")
  .all() as Array<{ name: string }>;
if (!subscriberColumns.some((col) => col.name === "watched_tickers")) {
  database.exec(
    `ALTER TABLE subscribers ADD COLUMN watched_tickers TEXT NOT NULL DEFAULT '[]'`,
  );
}

function parseWatchedTickers(raw: string | null | undefined): string[] {
  if (!raw) return [];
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
  const payload = JSON.stringify(briefing);
  const slot = getRunSlot(briefing.generatedAt);
  database
    .prepare(
      `INSERT INTO briefings (date, generated_at, data_as_of, payload_json)
       VALUES (@date, @generatedAt, @dataAsOf, @payload)
       ON CONFLICT(date) DO UPDATE SET
         generated_at = excluded.generated_at,
         data_as_of = excluded.data_as_of,
         payload_json = excluded.payload_json`,
    )
    .run({
      date: briefing.date,
      generatedAt: briefing.generatedAt,
      dataAsOf: briefing.dataAsOf,
      payload,
    });
  database
    .prepare(
      `INSERT INTO briefing_runs (date, slot, generated_at, data_as_of, payload_json)
       VALUES (@date, @slot, @generatedAt, @dataAsOf, @payload)
       ON CONFLICT(date, slot) DO UPDATE SET
         generated_at = excluded.generated_at,
         data_as_of = excluded.data_as_of,
         payload_json = excluded.payload_json`,
    )
    .run({
      date: briefing.date,
      slot,
      generatedAt: briefing.generatedAt,
      dataAsOf: briefing.dataAsOf,
      payload,
    });
}

export async function getBriefingRunsByDate(
  date: string,
): Promise<BriefingRun[]> {
  const rows = database
    .prepare(
      `SELECT slot, generated_at, data_as_of, payload_json
       FROM briefing_runs
       WHERE date = ?
       ORDER BY generated_at ASC`,
    )
    .all(date) as Array<{
    slot: BriefingRunSlot;
    generated_at: string;
    data_as_of: string;
    payload_json: string;
  }>;
  return rows.map((row) => ({
    slot: row.slot,
    generatedAt: row.generated_at,
    dataAsOf: row.data_as_of,
    briefing: JSON.parse(row.payload_json) as DailyBriefing,
  }));
}

export async function getLatestBriefing(): Promise<DailyBriefing | null> {
  const row = database
    .prepare("SELECT payload_json FROM briefings ORDER BY date DESC LIMIT 1")
    .get() as { payload_json: string } | undefined;
  return row ? (JSON.parse(row.payload_json) as DailyBriefing) : null;
}

export async function getRecentBriefings(limit = 14): Promise<DailyBriefing[]> {
  const safeLimit = Math.max(1, Math.min(30, Math.floor(limit)));
  const rows = database
    .prepare("SELECT payload_json FROM briefings ORDER BY date DESC LIMIT ?")
    .all(safeLimit) as Array<{ payload_json: string }>;
  return rows.map((row) => JSON.parse(row.payload_json) as DailyBriefing);
}

export async function listBriefingDates(limit = 120): Promise<string[]> {
  const safeLimit = Math.max(1, Math.min(366, Math.floor(limit)));
  const rows = database
    .prepare("SELECT date FROM briefings ORDER BY date DESC LIMIT ?")
    .all(safeLimit) as Array<{ date: string }>;
  return rows.map((row) => row.date);
}

export async function getBriefingByDate(
  date: string,
): Promise<DailyBriefing | null> {
  const row = database
    .prepare("SELECT payload_json FROM briefings WHERE date = ? LIMIT 1")
    .get(date) as { payload_json: string } | undefined;
  return row ? (JSON.parse(row.payload_json) as DailyBriefing) : null;
}

export async function getBriefingsByMonth(
  month: string,
): Promise<DailyBriefing[]> {
  const rows = database
    .prepare(
      "SELECT payload_json FROM briefings WHERE date LIKE ? ORDER BY date ASC",
    )
    .all(`${month}-%`) as Array<{ payload_json: string }>;
  return rows.map((row) => JSON.parse(row.payload_json) as DailyBriefing);
}

export async function getBriefingsSince(
  sinceDate: string,
  limit = 366,
): Promise<DailyBriefing[]> {
  const safeLimit = Math.max(1, Math.min(400, Math.floor(limit)));
  const rows = database
    .prepare(
      "SELECT payload_json FROM briefings WHERE date >= ? ORDER BY date ASC LIMIT ?",
    )
    .all(sinceDate, safeLimit) as Array<{ payload_json: string }>;
  return rows.map((row) => JSON.parse(row.payload_json) as DailyBriefing);
}

export async function getBriefingId(date: string): Promise<number | undefined> {
  const row = database
    .prepare("SELECT id FROM briefings WHERE date = ?")
    .get(date) as { id: number } | undefined;
  return row?.id;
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
  return database
    .prepare(
      `SELECT id, email, active, unsubscribe_token_hash
       FROM subscribers WHERE email = ?`,
    )
    .get(email) as
    | {
        id: number;
        email: string;
        active: number;
        unsubscribe_token_hash: string;
      }
    | undefined;
}

export async function savePendingSubscriber(
  email: string,
  verificationTokenHash: string,
  unsubscribeTokenHash: string,
  expiresAt: string,
): Promise<void> {
  database
    .prepare(
      `INSERT INTO subscribers
        (email, active, verification_token_hash, verification_expires_at,
         unsubscribe_token_hash, created_at)
       VALUES (?, 0, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         verification_token_hash = excluded.verification_token_hash,
         verification_expires_at = excluded.verification_expires_at,
         unsubscribe_token_hash = excluded.unsubscribe_token_hash
       WHERE subscribers.active = 0`,
    )
    .run(
      email,
      verificationTokenHash,
      expiresAt,
      unsubscribeTokenHash,
      new Date().toISOString(),
    );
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
  return database
    .prepare(
      `SELECT id, email, unsubscribe_token_hash
       FROM subscribers
       WHERE verification_token_hash = ?
         AND verification_expires_at > ?
         AND active = 0`,
    )
    .get(tokenHash, new Date().toISOString()) as
    | {
        id: number;
        email: string;
        unsubscribe_token_hash: string;
      }
    | undefined;
}

export async function activateSubscriber(tokenHash: string): Promise<boolean> {
  const result = database
    .prepare(
      `UPDATE subscribers
       SET active = 1, verification_token_hash = NULL,
           verification_expires_at = NULL, verified_at = ?
       WHERE verification_token_hash = ?
         AND verification_expires_at > ?
         AND active = 0`,
    )
    .run(new Date().toISOString(), tokenHash, new Date().toISOString());
  return result.changes === 1;
}

export async function deactivateSubscriber(tokenHash: string): Promise<boolean> {
  const result = database
    .prepare(
      `UPDATE subscribers
       SET active = 0
       WHERE unsubscribe_token_hash = ? AND active = 1`,
    )
    .run(tokenHash);
  return result.changes === 1;
}

export async function getActiveSubscribers(): Promise<Array<{
  id: number;
  email: string;
  unsubscribe_token_hash: string;
  watchedTickers: string[];
}>> {
  const rows = database
    .prepare(
      `SELECT id, email, unsubscribe_token_hash, watched_tickers
       FROM subscribers WHERE active = 1 ORDER BY id`,
    )
    .all() as Array<{
    id: number;
    email: string;
    unsubscribe_token_hash: string;
    watched_tickers: string | null;
  }>;
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    unsubscribe_token_hash: row.unsubscribe_token_hash,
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
  const row = database
    .prepare(
      `SELECT id, email, active, watched_tickers
       FROM subscribers WHERE unsubscribe_token_hash = ? LIMIT 1`,
    )
    .get(tokenHash) as
    | {
        id: number;
        email: string;
        active: number;
        watched_tickers: string | null;
      }
    | undefined;
  return row
    ? {
        id: row.id,
        email: row.email,
        active: row.active,
        watchedTickers: parseWatchedTickers(row.watched_tickers),
      }
    : undefined;
}

export async function updateSubscriberWatchlist(
  tokenHash: string,
  tickers: string[],
): Promise<boolean> {
  const normalized = [
    ...new Set(
      tickers
        .map((ticker) => ticker.trim().toUpperCase())
        .filter((ticker) => /^[A-Z.]{1,10}$/.test(ticker)),
    ),
  ].slice(0, 15);
  const result = database
    .prepare(
      `UPDATE subscribers
       SET watched_tickers = ?
       WHERE unsubscribe_token_hash = ?`,
    )
    .run(JSON.stringify(normalized), tokenHash);
  return result.changes === 1;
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
  return database
    .prepare(
      `SELECT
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
       ORDER BY s.created_at DESC`,
    )
    .all() as AdminSubscriberRow[];
}

export async function setSubscriberActive(
  id: number,
  active: boolean,
): Promise<boolean> {
  const result = active
    ? database
        .prepare(
          `UPDATE subscribers
           SET active = 1,
               verification_token_hash = NULL,
               verification_expires_at = NULL,
               verified_at = COALESCE(verified_at, ?)
           WHERE id = ?`,
        )
        .run(new Date().toISOString(), id)
    : database
        .prepare(`UPDATE subscribers SET active = 0 WHERE id = ?`)
        .run(id);
  return result.changes === 1;
}

export async function addActiveSubscriber(
  email: string,
  unsubscribeTokenHash: string,
): Promise<boolean> {
  const now = new Date().toISOString();
  const result = database
    .prepare(
      `INSERT INTO subscribers
         (email, active, verification_token_hash, verification_expires_at,
          unsubscribe_token_hash, created_at, verified_at)
       VALUES (?, 1, NULL, NULL, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         active = 1,
         verification_token_hash = NULL,
         verification_expires_at = NULL,
         verified_at = COALESCE(subscribers.verified_at, excluded.verified_at)`,
    )
    .run(email, unsubscribeTokenHash, now, now);
  return result.changes === 1;
}

export async function deleteSubscriber(id: number): Promise<boolean> {
  const tx = database.transaction((subscriberId: number) => {
    database
      .prepare(`DELETE FROM deliveries WHERE subscriber_id = ?`)
      .run(subscriberId);
    return database
      .prepare(`DELETE FROM subscribers WHERE id = ?`)
      .run(subscriberId);
  });
  return tx(id).changes === 1;
}

export async function beginDelivery(
  briefingId: number,
  subscriberId: number,
): Promise<boolean> {
  const now = new Date().toISOString();
  const result = database
    .prepare(
      `INSERT INTO deliveries (briefing_id, subscriber_id, status, attempted_at)
       VALUES (?, ?, 'sending', ?)
       ON CONFLICT (briefing_id, subscriber_id) DO UPDATE SET
         status = 'sending', attempted_at = excluded.attempted_at, error = NULL
       WHERE deliveries.status = 'failed'
          OR (deliveries.status = 'sending' AND deliveries.attempted_at < ?)`,
    )
    .run(briefingId, subscriberId, now, new Date(Date.now() - 30 * 60_000).toISOString());
  return result.changes === 1;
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
  const now = new Date().toISOString();
  const cutoff = new Date(
    Date.now() - AI_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  database
    .prepare(
      `INSERT INTO ai_logs
         (created_at, feature, model, status, latency_ms, input_tokens, output_tokens,
          input_preview, output_preview, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      now,
      entry.feature,
      entry.model,
      entry.status,
      Math.max(0, Math.round(entry.latencyMs)),
      entry.inputTokens ?? null,
      entry.outputTokens ?? null,
      truncatePreview(entry.inputPreview),
      truncatePreview(entry.outputPreview),
      entry.errorMessage ? entry.errorMessage.slice(0, 500) : null,
    );
  database.prepare(`DELETE FROM ai_logs WHERE created_at < ?`).run(cutoff);
}

export async function listAiLogs(limit = 200): Promise<AiLogRow[]> {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const cutoff = new Date(
    Date.now() - AI_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
  return database
    .prepare(
      `SELECT id, created_at, feature, model, status, latency_ms,
              input_tokens, output_tokens, input_preview, output_preview, error_message
       FROM ai_logs
       WHERE created_at >= ?
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .all(cutoff, safeLimit) as AiLogRow[];
}

export async function finishDelivery(
  briefingId: number,
  subscriberId: number,
  error?: string,
): Promise<void> {
  database
    .prepare(
      `UPDATE deliveries
       SET status = ?, attempted_at = ?, sent_at = ?, error = ?
       WHERE briefing_id = ? AND subscriber_id = ?`,
    )
    .run(
      error ? "failed" : "sent",
      new Date().toISOString(),
      error ? null : new Date().toISOString(),
      error ?? null,
      briefingId,
      subscriberId,
    );
}
