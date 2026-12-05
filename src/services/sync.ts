import fs from "node:fs";
import pLimit from "p-limit";
import { config } from "../config/index.js";
import {
  mapRowsToStockItems,
  stocksAllOne,
  stocksAllOneFromMap,
} from "../domain/mapper.js";
import {
  formatBatchErrorRu,
  translateThrownErrorRu,
} from "../domain/errors.ru.js";
import type {
  FailedItem,
  FileMode,
  InvalidRow,
  StockListItem,
  StockUpdateItem,
} from "../domain/types.js";
import { readStocksCsv } from "../infra/csv/parser.js";
import { currentLogPath, error as logError, info } from "../infra/logger.js";
import {
  buildBarcodeToChrtIdMap,
  chunk,
  resolveWarehouseId,
  updateStocksBatch,
} from "../infra/wb/client.js";
import {
  beginRun,
  finishRun,
  getLastKnownBarcodes,
  patchRun,
  setLastKnownBarcodes,
} from "./state.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nowIso(): string {
  return new Date().toISOString();
}

function detectFileMode(filePath: string): { mode: FileMode; mtimeMs?: number } {
  if (!fs.existsSync(filePath)) {
    return { mode: "missing" };
  }
  const stat = fs.statSync(filePath);
  const ageMs = Date.now() - stat.mtimeMs;
  const staleMs = config.staleFileHours * 60 * 60 * 1000;
  if (ageMs > staleMs) {
    return { mode: "stale", mtimeMs: stat.mtimeMs };
  }
  return { mode: "normal", mtimeMs: stat.mtimeMs };
}

function countDataLines(filePath: string): number {
  const content = fs.readFileSync(filePath, "utf8");
  const lines = content.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return 0;
  const header = lines[0].toLowerCase();
  const hasHeader = header.includes("баркод") || header.includes("barcode");
  return hasHeader ? Math.max(0, lines.length - 1) : lines.length;
}

async function sendAllBatches(
  warehouseId: number,
  items: StockUpdateItem[],
): Promise<{ ok: boolean; failed: FailedItem[]; rateLimited: boolean }> {
  const batches = chunk(items, config.batchSize);
  const limit = pLimit(config.concurrency);
  const failed: FailedItem[] = [];
  let rateLimited = false;

  const results = await Promise.all(
    batches.map((batch, index) =>
      limit(async () => {
        const result = await updateStocksBatch(warehouseId, batch);
        if (!result.ok) {
          if (result.rateLimited) rateLimited = true;
          failed.push({
            reason: formatBatchErrorRu(index + 1, batches.length, result.status, result.data),
          });
          return false;
        }
        return true;
      }),
    ),
  );

  return { ok: results.every(Boolean) && failed.length === 0, failed, rateLimited };
}

export async function runSyncOnce(): Promise<boolean> {
  beginRun();
  const started = Date.now();
  let retries = 0;
  let invalidRows: InvalidRow[] = [];
  let unmappedBarcodes: string[] = [];
  let mode: FileMode = "normal";
  let warehouseId: number | null = null;
  let updatedCount = 0;
  let csvRows = 0;
  let toSend = 0;
  let stockSum = 0;
  let rawLines = 0;

  try {
    info("Sync started", { csv: config.stocksCsvPath });
    patchRun({
      phase: "csv",
      message: "1/3 Читаем stocks.csv…",
      csvStep: {
        status: "running",
        at: nowIso(),
        path: config.stocksCsvPath,
        mode: null,
        rawLines: 0,
        uniqueBarcodes: 0,
        error: null,
      },
    });

    const detected = detectFileMode(config.stocksCsvPath);
    mode = detected.mode;
    info("File mode", detected);

    if (mode === "missing") {
      patchRun({
        mode,
        csvStep: {
          status: "error",
          at: nowIso(),
          path: config.stocksCsvPath,
          mode,
          rawLines: 0,
          uniqueBarcodes: 0,
          error: "Файл не найден",
        },
        message: "CSV отсутствует → всем остаток 1",
      });
    } else {
      rawLines = countDataLines(config.stocksCsvPath);
      patchRun({
        mode,
        csvStep: {
          status: mode === "stale" ? "ok" : "ok",
          at: nowIso(),
          path: config.stocksCsvPath,
          mode,
          rawLines,
          uniqueBarcodes: 0,
          error: mode === "stale" ? "Файл старше часа" : null,
        },
      });
    }

    patchRun({
      phase: "normalize",
      message: "2/3 Нормализация и маппинг…",
      normalizeStep: {
        status: "running",
        at: nowIso(),
        validRows: 0,
        brokenRows: 0,
        unmapped: 0,
        readyToSend: 0,
        stockSum: 0,
        brokenSamples: [],
      },
      sendStep: {
        status: "pending",
        at: null,
        warehouseId: null,
        updated: 0,
        retries: 0,
        error: null,
      },
    });

    warehouseId = await resolveWarehouseId(config.warehouseId);
    info("Using warehouse", { warehouseId });

    const barcodeToChrtId = await buildBarcodeToChrtIdMap();
    info("Barcode map loaded", { size: barcodeToChrtId.size });

    let items: StockUpdateItem[] = [];
    let stockItems: StockListItem[] = [];
    const roundedByBarcode = new Map<string, string>();

    if (mode === "normal") {
      const parsed = readStocksCsv(config.stocksCsvPath);
      invalidRows = parsed.invalidRows;
      csvRows = parsed.rows.length;
      for (const r of parsed.roundedRows) {
        roundedByBarcode.set(r.barcode, r.original);
      }
      setLastKnownBarcodes(parsed.rows.map((r) => r.barcode));
      const mapped = mapRowsToStockItems(parsed.rows, barcodeToChrtId);
      items = mapped.items;
      unmappedBarcodes = mapped.unmappedBarcodes;

      const unmappedSet = new Set(unmappedBarcodes);
      const itemBySku = new Map(items.map((i) => [i.sku!, i]));

      for (const row of parsed.rows) {
        if (unmappedSet.has(row.barcode)) {
          stockItems.push({
            barcode: row.barcode,
            amount: row.amount,
            status: "unmapped",
            reason: "нет chrtId в карточках WB",
          });
          continue;
        }
        const item = itemBySku.get(row.barcode);
        const original = roundedByBarcode.get(row.barcode);
        stockItems.push({
          barcode: row.barcode,
          amount: row.amount,
          chrtId: item?.chrtId,
          status: original ? "rounded" : "ready",
          reason: original
            ? `дробный остаток «${original}» округлён до ${row.amount} (WB принимает только целые)`
            : undefined,
        });
      }

      for (const row of invalidRows) {
        const barcode = row.raw.split(";")[0]?.trim() || "—";
        stockItems.push({
          barcode,
          amount: 0,
          status: "broken",
          reason: row.reason,
        });
      }

      patchRun({
        csvStep: {
          status: "ok",
          at: nowIso(),
          path: config.stocksCsvPath,
          mode,
          rawLines,
          uniqueBarcodes: csvRows,
          error: null,
        },
      });
    } else {
      const known = getLastKnownBarcodes();
      csvRows = known.length;
      if (known.length > 0) {
        const mapped = stocksAllOne(known, barcodeToChrtId);
        items = mapped.items;
        unmappedBarcodes = mapped.unmappedBarcodes;
      } else if (barcodeToChrtId.size > 0) {
        const mapped = stocksAllOneFromMap(barcodeToChrtId);
        items = mapped.items;
        csvRows = items.length;
      } else {
        throw new Error(
          "Нет списка баркодов и карты Content API, чтобы выставить остаток 1",
        );
      }
      info(`Stale/missing fallback: setting amount=1 for ${items.length} items`);
      stockItems = items.map((i) => ({
        barcode: i.sku ?? String(i.chrtId),
        amount: i.amount,
        chrtId: i.chrtId,
        status: "ready" as const,
        reason: "файл недоступен/устарел → остаток 1",
      }));
      for (const barcode of unmappedBarcodes) {
        stockItems.push({
          barcode,
          amount: 1,
          status: "unmapped",
          reason: "нет chrtId в карточках WB",
        });
      }
      patchRun({
        csvStep: {
          status: mode === "missing" ? "error" : "ok",
          at: nowIso(),
          path: config.stocksCsvPath,
          mode,
          rawLines,
          uniqueBarcodes: csvRows,
          error:
            mode === "missing"
              ? "Файла нет — берём известные баркоды / карту WB"
              : "Файл устарел — всем amount=1",
        },
      });
    }

    toSend = items.length;
    stockSum = items.reduce((sum, item) => sum + item.amount, 0);
    const validRows = mode === "normal" ? csvRows : items.length + unmappedBarcodes.length;

    patchRun({
      csvRows,
      toSend,
      stockSum,
      invalidRows: invalidRows.length,
      unmappedBarcodes,
      warehouseId,
      stockItems,
      normalizeStep: {
        status: toSend > 0 ? "ok" : "error",
        at: nowIso(),
        validRows,
        brokenRows: invalidRows.length,
        unmapped: unmappedBarcodes.length,
        readyToSend: toSend,
        stockSum,
        brokenSamples: invalidRows.slice(0, 30),
      },
      failed: [
        ...unmappedBarcodes.map((barcode) => ({
          barcode,
          reason: "нет chrtId в карточках WB",
        })),
        ...invalidRows.map((row) => ({
          barcode: row.raw.split(";")[0],
          reason: row.reason,
        })),
      ],
      message: `2/3 Нормализация: к отправке ${toSend}, битых ${invalidRows.length}, без chrtId ${unmappedBarcodes.length}`,
    });

    if (items.length === 0) {
      throw new Error("После нормализации нечего отправлять в WB");
    }

    patchRun({
      phase: "send",
      message: `3/3 Отправка в WB (${items.length} позиций)…`,
      sendStep: {
        status: "running",
        at: nowIso(),
        warehouseId,
        updated: 0,
        retries: 0,
        error: null,
      },
    });

    let lastFailed: FailedItem[] = [];
    let success = false;

    while (retries <= config.maxRetries) {
      if (retries > 0) {
        const backoff = Math.min(2000 * 2 ** (retries - 1), 60_000);
        patchRun({
          retries,
          sendStep: {
            status: "running",
            at: nowIso(),
            warehouseId,
            updated: 0,
            retries,
            error: `Повтор #${retries}`,
          },
          message: `3/3 Повтор отправки #${retries}…`,
        });
        info(`Full-file retry #${retries}, backoff ${backoff}ms`);
        await sleep(backoff);
      }

      info("Sending stocks", {
        items: items.length,
        batches: Math.ceil(items.length / config.batchSize),
        concurrency: config.concurrency,
        batchSize: config.batchSize,
      });

      const result = await sendAllBatches(warehouseId, items);
      if (result.ok) {
        success = true;
        updatedCount = items.length;
        lastFailed = [];
        break;
      }

      lastFailed = result.failed;
      retries += 1;
      if (result.rateLimited) {
        info("Rate limited by WB, extended backoff before next full retry");
        await sleep(30_000);
      }
      if (retries > config.maxRetries) break;
    }

    const failed: FailedItem[] = [
      ...lastFailed,
      ...unmappedBarcodes.map((barcode) => ({
        barcode,
        reason: "нет chrtId в карточках WB",
      })),
      ...invalidRows.map((row) => ({
        barcode: row.raw.split(";")[0],
        reason: row.reason,
      })),
    ];

    if (success) {
      stockItems = stockItems.map((s) =>
        s.status === "ready" || s.status === "rounded"
          ? { ...s, status: "sent" as const }
          : s,
      );
    } else {
      stockItems = stockItems.map((s) =>
        s.status === "ready" || s.status === "rounded"
          ? {
              ...s,
              status: "failed" as const,
              reason: lastFailed[0]?.reason ?? "ошибка отправки в WB",
            }
          : s,
      );
    }

    finishRun({
      success,
      mode,
      csvRows,
      toSend,
      stockSum,
      updatedCount: success ? updatedCount : 0,
      failed,
      invalidRows: invalidRows.length,
      unmappedBarcodes,
      retries,
      warehouseId,
      stockItems,
      phase: success ? "done" : "error",
      message: success
        ? `Готово: CSV прочитан, нормализован, в WB ушло ${updatedCount}`
        : `Отправка в WB не удалась после ${retries} повтор(ов)`,
      durationMs: Date.now() - started,
      logPath: currentLogPath(),
      sendStep: {
        status: success ? "ok" : "error",
        at: nowIso(),
        warehouseId,
        updated: success ? updatedCount : 0,
        retries,
        error: success ? null : lastFailed[0]?.reason ?? "Ошибка Wildberries",
      },
    });

    if (success) {
      info("Sync finished OK", { updatedCount, retries, mode, stockSum });
    } else {
      logError("Sync finished with errors", { retries, failed: lastFailed });
    }

    return success;
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    const message = translateThrownErrorRu(raw);
    logError("Sync crashed", { message: raw });
    finishRun({
      success: false,
      mode,
      csvRows,
      toSend,
      stockSum,
      updatedCount: 0,
      failed: [{ reason: message }],
      invalidRows: invalidRows.length,
      unmappedBarcodes,
      retries,
      warehouseId,
      phase: "error",
      message: `Ошибка: ${message}`,
      durationMs: Date.now() - started,
      logPath: currentLogPath(),
      sendStep: {
        status: "error",
        at: nowIso(),
        warehouseId,
        updated: 0,
        retries,
        error: message,
      },
    });
    return false;
  }
}
