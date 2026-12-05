import { config } from "./config/index.js";
import { error as logError, info } from "./infra/logger.js";
import { setNextRunAt } from "./services/state.js";
import { runSyncOnce } from "./services/sync.js";
import { startServer } from "./web/server.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  info("Starting WB stocks sync", {
    once: config.once,
    csv: config.stocksCsvPath,
    marketplace: config.marketplaceApi,
    content: config.contentApi,
    concurrency: config.concurrency,
    batchSize: config.batchSize,
    syncIntervalMs: config.syncIntervalMs,
  });

  if (config.once) {
    const ok = await runSyncOnce();
    process.exit(ok ? 0 : 1);
  }

  await startServer();

  // После каждого прохода ждём ровно SYNC_INTERVAL_MS — так CSV читается раз в минуту
  // по завершении, а не «плывёт» из‑за setInterval + длинного sync.
  for (;;) {
    setNextRunAt(null);
    try {
      await runSyncOnce();
    } catch (err) {
      logError("Sync tick failed", err);
    }
    const next = new Date(Date.now() + config.syncIntervalMs).toISOString();
    setNextRunAt(next);
    info("Next CSV read scheduled", { nextRunAt: next, inMs: config.syncIntervalMs });
    await sleep(config.syncIntervalMs);
  }
}

main().catch((err) => {
  logError("Fatal", err);
  process.exit(1);
});
