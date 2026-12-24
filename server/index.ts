import express from "express";
import cron from "node-cron";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import app from "./app.js";
import { config, isEmailConfigured, isMarketConfigured } from "./config.js";
import { runDailyBriefing } from "./jobs.js";

const frontendDirectory = resolve("dist");
const frontendIndex = resolve(frontendDirectory, "index.html");
if (existsSync(frontendIndex)) {
  app.use(express.static(frontendDirectory));
  app.use((request, response, next) => {
    if (request.method !== "GET" || request.path.startsWith("/api/")) {
      next();
      return;
    }
    response.sendFile(frontendIndex, (error) => {
      if (error) next(error);
    });
  });
}

const server = app.listen(config.port, config.host, () => {
  console.info(`Marketbrief API listening on http://${config.host}:${config.port}`);
  console.info(
    `Providers: market ${isMarketConfigured ? "configured" : "not configured"}, email ${isEmailConfigured ? "configured" : "not configured"}.`,
  );
});

cron.schedule(
  config.dailyCron,
  async () => {
    try {
      await runDailyBriefing();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Scheduled briefing failed.";
      console.error(`Scheduled briefing failed: ${message}`);
    }
  },
  { timezone: config.scheduleTimeZone, noOverlap: true },
);

function shutdown(): void {
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
