import express from "express";
import { config } from "../config/index.js";
import { currentLogPath, getRecentHttp, httpStats } from "../infra/logger.js";
import { getHistory, getState, isRunning } from "../services/state.js";
import { renderStatusPage } from "./statusPage.js";

export function createServer() {
  const app = express();

  app.get("/health", (_req, res) => {
    res.json({ ok: true, running: isRunning() });
  });

  app.get("/api/status", (_req, res) => {
    const state = getState();
    res.json({
      ...state,
      running: isRunning(),
      logPath: currentLogPath(),
      csvPath: config.stocksCsvPath,
      syncIntervalMs: config.syncIntervalMs,
      history: getHistory(),
      recentHttp: getRecentHttp(40),
      httpStats: httpStats(40),
      now: new Date().toISOString(),
    });
  });

  app.get("/", (_req, res) => {
    res.type("html").send(renderStatusPage());
  });

  return app;
}

export function startServer(): Promise<void> {
  const app = createServer();
  return new Promise((resolve) => {
    app.listen(config.port, () => {
      console.log(`[INFO] Status page http://localhost:${config.port}`);
      resolve();
    });
  });
}
