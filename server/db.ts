import { config } from "./config.js";
import type { DailyBriefing } from "./types.js";

type DatabaseAdapter = typeof import("./db-sqlite.js");
let adapterPromise: Promise<DatabaseAdapter> | undefined;

function getAdapter(): Promise<DatabaseAdapter> {
  if (!adapterPromise) {
    if (config.databaseUrl) {
      adapterPromise = import("./db-neon.js");
    } else if (
      process.env.VERCEL === "1" &&
      process.env.VERCEL_ENV !== "development"
    ) {
      throw new Error("DATABASE_URL is required when running on Vercel.");
    } else {
      adapterPromise = import("./db-sqlite.js");
    }
  }
  return adapterPromise;
}

export async function saveBriefing(briefing: DailyBriefing): Promise<void> {
  await (await getAdapter()).saveBriefing(briefing);
}

export async function getLatestBriefing(): Promise<DailyBriefing | null> {
  return (await getAdapter()).getLatestBriefing();
}

export async function getRecentBriefings(limit = 14): Promise<DailyBriefing[]> {
  return (await getAdapter()).getRecentBriefings(limit);
}

export async function listBriefingDates(limit = 120): Promise<string[]> {
  return (await getAdapter()).listBriefingDates(limit);
}

export async function getBriefingByDate(
  date: string,
): Promise<DailyBriefing | null> {
  return (await getAdapter()).getBriefingByDate(date);
}

export async function getBriefingsByMonth(
  month: string,
): Promise<DailyBriefing[]> {
  return (await getAdapter()).getBriefingsByMonth(month);
}

export async function getBriefingsSince(
  sinceDate: string,
  limit = 366,
): Promise<DailyBriefing[]> {
  return (await getAdapter()).getBriefingsSince(sinceDate, limit);
}

export async function getBriefingId(date: string): Promise<number | undefined> {
  return (await getAdapter()).getBriefingId(date);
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
  return (await getAdapter()).findSubscriber(email);
}

export async function savePendingSubscriber(
  email: string,
  verificationTokenHash: string,
  unsubscribeTokenHash: string,
  expiresAt: string,
): Promise<void> {
  const database = await getAdapter();
  await database.savePendingSubscriber(
    email,
    verificationTokenHash,
    unsubscribeTokenHash,
    expiresAt,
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
  return (await getAdapter()).findSubscriberByVerificationToken(tokenHash);
}

export async function activateSubscriber(tokenHash: string): Promise<boolean> {
  return (await getAdapter()).activateSubscriber(tokenHash);
}

export async function deactivateSubscriber(tokenHash: string): Promise<boolean> {
  return (await getAdapter()).deactivateSubscriber(tokenHash);
}

export async function getActiveSubscribers(): Promise<
  Array<{
    id: number;
    email: string;
    unsubscribe_token_hash: string;
    watchedTickers: string[];
  }>
> {
  return (await getAdapter()).getActiveSubscribers();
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
  return (await getAdapter()).getSubscriberByUnsubscribeToken(tokenHash);
}

export async function updateSubscriberWatchlist(
  tokenHash: string,
  tickers: string[],
): Promise<boolean> {
  return (await getAdapter()).updateSubscriberWatchlist(tokenHash, tickers);
}

export type {
  AdminSubscriberRow,
  AiLogEntryInput,
  AiLogRow,
  BriefingRun,
  BriefingRunSlot,
} from "./db-sqlite.js";

export async function saveAiLog(
  entry: import("./db-sqlite.js").AiLogEntryInput,
): Promise<void> {
  try {
    await (await getAdapter()).saveAiLog(entry);
  } catch (error) {
    console.warn(
      "Could not persist AI log:",
      error instanceof Error ? error.message : error,
    );
  }
}

export async function listAiLogs(limit = 200) {
  return (await getAdapter()).listAiLogs(limit);
}

export async function getBriefingRunsByDate(date: string) {
  return (await getAdapter()).getBriefingRunsByDate(date);
}

export async function listAllSubscribers() {
  return (await getAdapter()).listAllSubscribers();
}

export async function setSubscriberActive(
  id: number,
  active: boolean,
): Promise<boolean> {
  return (await getAdapter()).setSubscriberActive(id, active);
}

export async function addActiveSubscriber(
  email: string,
  unsubscribeTokenHash: string,
): Promise<boolean> {
  return (await getAdapter()).addActiveSubscriber(email, unsubscribeTokenHash);
}

export async function deleteSubscriber(id: number): Promise<boolean> {
  return (await getAdapter()).deleteSubscriber(id);
}

export async function beginDelivery(
  briefingId: number,
  subscriberId: number,
): Promise<boolean> {
  return (await getAdapter()).beginDelivery(briefingId, subscriberId);
}

export async function finishDelivery(
  briefingId: number,
  subscriberId: number,
  error?: string,
): Promise<void> {
  const database = await getAdapter();
  await database.finishDelivery(briefingId, subscriberId, error);
}
