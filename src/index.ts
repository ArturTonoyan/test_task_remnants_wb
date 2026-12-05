import { config } from "./config/index.js";
import { error as logError, info } from "./infra/logger.js";
import { runMarkingOnce } from "./services/marking.js";
import { setNextRunAt } from "./services/state.js";
import { runSyncOnce } from "./services/sync.js";
import { startServer } from "./web/server.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTick(): Promise<boolean> {
  const syncOk = await runSyncOnce();
  // пауза после burst PUT stocks — иначе orders/supplies ловят 429 на учебном контуре
  await sleep(Math.max(2000, config.requestIntervalMs * 4));
  try {
    await runMarkingOnce();
  } catch (err) {
    logError("Marking tick failed", err);
  }
  return syncOk;
}

async function main(): Promise<void> {
  info("Starting WB stocks sync + marking", {
    once: config.once,
    csv: config.stocksCsvPath,
    markingCodes: config.markingCodesPath,
    markedArticles: config.markedArticles,
    marketplace: config.marketplaceApi,
    content: config.contentApi,
    concurrency: config.concurrency,
    batchSize: config.batchSize,
    syncIntervalMs: config.syncIntervalMs,
  });

  if (config.once) {
    const ok = await runTick();
    process.exit(ok ? 0 : 1);
  }

  await startServer();

  // После каждого прохода ждём ровно SYNC_INTERVAL_MS — так CSV читается раз в минуту
  // по завершении, а не «плывёт» из‑за setInterval + длинного sync.
  // С первой записи на «Склад Химки» сервис не останавливаем.
  for (;;) {
    setNextRunAt(null);
    try {
      await runTick();
    } catch (err) {
      logError("Sync tick failed", err);
    }
    const next = new Date(Date.now() + config.syncIntervalMs).toISOString();
    setNextRunAt(next);
    info("Next CSV/marking cycle scheduled", {
      nextRunAt: next,
      inMs: config.syncIntervalMs,
    });
    await sleep(config.syncIntervalMs);
  }
}

main().catch((err) => {
  logError("Fatal", err);
  process.exit(1);
});
