import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const databaseDirectory = mkdtempSync(join(tmpdir(), "marketbrief-db-test-"));
process.env.DATABASE_PATH = join(databaseDirectory, "marketbrief.sqlite");
process.env.DATABASE_URL = "";
delete process.env.VERCEL;

const database = await import("./db.js");

after(() => {
  rmSync(databaseDirectory, { recursive: true, force: true });
});

test("persists briefings and subscription delivery state", async () => {
  const briefing = {
    date: "2026-12-24",
    generatedAt: "2026-12-24T20:00:00.000Z",
    dataAsOf: "2026-12-24T19:59:00.000Z",
    sourceCoverage: "Test source coverage",
    marketSummary: "Test market summary",
    benchmarks: [],
    picks: [],
    warnings: [],
  };
  await database.saveBriefing(briefing);
  assert.deepEqual(await database.getLatestBriefing(), briefing);

  await database.savePendingSubscriber(
    "subscriber@example.com",
    "verification-hash",
    "unsubscribe-hash",
    new Date(Date.now() + 60_000).toISOString(),
  );
  const pending = await database.findSubscriber("subscriber@example.com");
  assert.equal(pending?.active, 0);
  assert.equal(await database.activateSubscriber("verification-hash"), true);

  const active = await database.getActiveSubscribers();
  assert.equal(active.length, 1);
  const subscriber = active[0];
  assert.ok(subscriber);
  assert.equal(subscriber.id, pending?.id);

  const briefingId = await database.getBriefingId(briefing.date);
  assert.ok(briefingId);
  assert.equal(await database.beginDelivery(briefingId, subscriber.id), true);
  await database.finishDelivery(briefingId, subscriber.id);
  assert.equal(await database.beginDelivery(briefingId, subscriber.id), false);

  assert.equal(await database.deactivateSubscriber("unsubscribe-hash"), true);
  assert.equal((await database.getActiveSubscribers()).length, 0);

  // Verify archive date/month query helpers
  const dates = await database.listBriefingDates(10);
  assert.deepEqual(dates, ["2026-12-24"]);
  const byDate = await database.getBriefingByDate("2026-12-24");
  assert.deepEqual(byDate, briefing);
  const byMonth = await database.getBriefingsByMonth("2026-12");
  assert.equal(byMonth.length, 1);
  assert.equal(byMonth[0]?.date, "2026-12-24");
  assert.equal((await database.getBriefingsByMonth("2025-01")).length, 0);

  // Verify intraday briefing_runs tracking
  const runs = await database.getBriefingRunsByDate("2026-12-24");
  assert.equal(runs.length, 1);
  assert.equal(runs[0]?.briefing.date, "2026-12-24");

  // Verify admin subscriber management helpers
  assert.equal(
    await database.addActiveSubscriber("friend@example.com", "friend-unsub"),
    true,
  );
  // Verify smart watchlist email alert preferences
  assert.equal(
    await database.updateSubscriberWatchlist("friend-unsub", ["aapl", "NVDA", "aapl"]),
    true,
  );
  const friendByToken =
    await database.getSubscriberByUnsubscribeToken("friend-unsub");
  assert.deepEqual(friendByToken?.watchedTickers, ["AAPL", "NVDA"]);
  const activeWithAlerts = await database.getActiveSubscribers();
  assert.deepEqual(
    activeWithAlerts.find((s) => s.email === "friend@example.com")?.watchedTickers,
    ["AAPL", "NVDA"],
  );
  const allSubs = await database.listAllSubscribers();
  assert.equal(allSubs.length, 2);
  const friend = allSubs.find((s) => s.email === "friend@example.com");
  assert.ok(friend);
  assert.equal(friend.active, 1);
  assert.equal(await database.setSubscriberActive(friend.id, false), true);
  assert.equal(
    (await database.listAllSubscribers()).find((s) => s.id === friend.id)?.active,
    0,
  );
  assert.equal(await database.deleteSubscriber(friend.id), true);
  assert.equal((await database.listAllSubscribers()).length, 1);

  // Verify AI call log persistence & listing (14-day window)
  await database.saveAiLog({
    feature: "sentiment",
    model: "gemini-3.5-flash-lite",
    status: "ok",
    latencyMs: 420,
    inputTokens: 300,
    outputTokens: 120,
    inputPreview: '[{"ticker":"AAPL"}]',
    outputPreview: '{"results":[{"ticker":"AAPL","sentimentScore":65}]}',
  });
  const aiLogs = await database.listAiLogs(20);
  assert.equal(aiLogs.length, 1);
  assert.equal(aiLogs[0]?.feature, "sentiment");
  assert.equal(aiLogs[0]?.status, "ok");
  assert.equal(aiLogs[0]?.input_tokens, 300);
});
