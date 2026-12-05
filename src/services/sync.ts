import fs from "node:fs";
import pLimit from "p-limit";
import { config } from "../config/index.js";
import {
  mapRowsToStockItems,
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
  StockRow,
  StockUpdateItem,
  Warehouse,
  WarehouseSendResult,
} from "../domain/types.js";
import { resolveWarehouseIdByName } from "../domain/warehouse.js";
import { readStocksCsv } from "../infra/csv/parser.js";
import { currentLogPath, error as logError, info } from "../infra/logger.js";
import {
  buildBarcodeToChrtIdMap,
  chunk,
  listWarehouses,
  updateStocksBatch,
} from "../infra/wb/client.js";
import {
  beginRun,
  finishRun,
  getLastKnownRows,
  patchRun,
  setLastKnownRows,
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

async function sendWarehouseWithRetry(
  warehouseLabel: string,
  warehouseId: number,
  items: StockUpdateItem[],
): Promise<WarehouseSendResult> {
  let retries = 0;
  let lastFailed: FailedItem[] = [];

  while (retries <= config.maxRetries) {
    if (retries > 0) {
      const backoff = Math.min(2000 * 2 ** (retries - 1), 60_000);
      info(`Full-file retry #${retries} for warehouse ${warehouseLabel}`, {
        warehouseId,
        backoff,
      });
      await sleep(backoff);
    }

    info("Sending stocks", {
      warehouse: warehouseLabel,
      warehouseId,
      items: items.length,
      batches: Math.ceil(items.length / config.batchSize),
      concurrency: config.concurrency,
      batchSize: config.batchSize,
    });

    const result = await sendAllBatches(warehouseId, items);
    if (result.ok) {
      return {
        warehouse: warehouseLabel,
        warehouseId,
        updated: items.length,
        retries,
        ok: true,
        error: null,
      };
    }

    lastFailed = result.failed;
    retries += 1;
    if (result.rateLimited) {
      info("Rate limited by WB, extended backoff before next full retry");
      await sleep(30_000);
    }
    if (retries > config.maxRetries) break;
  }

  return {
    warehouse: warehouseLabel,
    warehouseId,
    updated: 0,
    retries,
    ok: false,
    error: lastFailed[0]?.reason ?? "ошибка отправки в WB",
  };
}

function groupItemsByWarehouse(
  items: StockUpdateItem[],
): Map<number, { label: string; items: StockUpdateItem[] }> {
  const groups = new Map<number, { label: string; items: StockUpdateItem[] }>();
  for (const item of items) {
    const id = item.warehouseId;
    if (id === undefined) continue;
    const label = item.warehouse || String(id);
    const existing = groups.get(id);
    if (existing) {
      existing.items.push(item);
    } else {
      groups.set(id, { label, items: [item] });
    }
  }
  return groups;
}

function assignWarehouseIds(
  rows: StockRow[],
  warehouses: Warehouse[],
): {
  resolved: Array<StockRow & { warehouseId: number }>;
  unknownWarehouses: string[];
} {
  const resolved: Array<StockRow & { warehouseId: number }> = [];
  const unknownWarehouses: string[] = [];
  const seenUnknown = new Set<string>();

  for (const row of rows) {
    const id = resolveWarehouseIdByName(row.warehouse, warehouses, config.warehouseId);
    if (id === undefined) {
      if (!seenUnknown.has(row.warehouse)) {
        seenUnknown.add(row.warehouse);
        unknownWarehouses.push(row.warehouse || "(пусто)");
      }
      continue;
    }
    resolved.push({ ...row, warehouseId: id });
  }

  return { resolved, unknownWarehouses };
}

export async function runSyncOnce(): Promise<boolean> {
  beginRun();
  const started = Date.now();
  let retries = 0;
  let invalidRows: InvalidRow[] = [];
  let unmappedBarcodes: string[] = [];
  let mode: FileMode = "normal";
  let warehouseId: number | null = null;
  let warehouseIds: number[] = [];
  let warehouseResults: WarehouseSendResult[] = [];
  let updatedCount = 0;
  let csvRows = 0;
  let toSend = 0;
  let stockSum = 0;
  let rawLines = 0;
  let stockItems: StockListItem[] = [];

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
          status: "ok",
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

    const warehouses = await listWarehouses();
    info("Warehouses loaded", {
      count: warehouses.length,
      names: warehouses.map((w) => `${w.name}#${w.id}`),
    });

    const barcodeToChrtId = await buildBarcodeToChrtIdMap();
    info("Barcode map loaded", { size: barcodeToChrtId.size });

    let items: StockUpdateItem[] = [];
    const roundedByKey = new Map<string, string>();
    const unknownWarehouses: string[] = [];

    if (mode === "normal") {
      const parsed = readStocksCsv(config.stocksCsvPath);
      invalidRows = parsed.invalidRows;
      csvRows = parsed.rows.length;
      for (const r of parsed.roundedRows) {
        roundedByKey.set(`${r.barcode}\0${r.warehouse}`, r.original);
      }
      setLastKnownRows(parsed.rows);

      const assigned = assignWarehouseIds(parsed.rows, warehouses);
      unknownWarehouses.push(...assigned.unknownWarehouses);

      const mapped = mapRowsToStockItems(assigned.resolved, barcodeToChrtId);
      unmappedBarcodes = mapped.unmappedBarcodes;

      const resolvedByBarcodeWh = new Map<string, (typeof assigned.resolved)[number]>(
        assigned.resolved.map((r) => [`${r.barcode}\0${r.warehouse}`, r]),
      );

      items = mapped.items.map((item) => {
        const key = `${item.sku}\0${item.warehouse ?? ""}`;
        const row = resolvedByBarcodeWh.get(key);
        return {
          ...item,
          warehouseId: row?.warehouseId,
          warehouse: row?.warehouse ?? item.warehouse,
        };
      });

      const unmappedSet = new Set(unmappedBarcodes);
      const unknownSet = new Set(
        parsed.rows
          .filter((r) => !resolvedByBarcodeWh.has(`${r.barcode}\0${r.warehouse}`))
          .map((r) => `${r.barcode}\0${r.warehouse}`),
      );

      for (const row of parsed.rows) {
        const key = `${row.barcode}\0${row.warehouse}`;
        if (unknownSet.has(key)) {
          stockItems.push({
            barcode: row.barcode,
            amount: row.amount,
            warehouse: row.warehouse,
            status: "failed",
            reason: `неизвестный склад «${row.warehouse}»`,
          });
          continue;
        }
        if (unmappedSet.has(row.barcode)) {
          stockItems.push({
            barcode: row.barcode,
            amount: row.amount,
            warehouse: row.warehouse,
            warehouseId: resolvedByBarcodeWh.get(key)?.warehouseId,
            status: "unmapped",
            reason: "нет chrtId в карточках WB",
          });
          continue;
        }
        const resolved = resolvedByBarcodeWh.get(key);
        const original = roundedByKey.get(key);
        stockItems.push({
          barcode: row.barcode,
          amount: row.amount,
          warehouse: row.warehouse,
          warehouseId: resolved?.warehouseId,
          chrtId: items.find(
            (i) => i.sku === row.barcode && i.warehouse === row.warehouse,
          )?.chrtId,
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
      const known = getLastKnownRows();
      csvRows = known.length;
      if (known.length > 0) {
        const withOne = known.map((r) => ({ ...r, amount: 1 }));
        const assigned = assignWarehouseIds(withOne, warehouses);
        unknownWarehouses.push(...assigned.unknownWarehouses);
        const mapped = mapRowsToStockItems(assigned.resolved, barcodeToChrtId);
        items = mapped.items.map((item) => {
          const row = assigned.resolved.find(
            (r) => r.barcode === item.sku && r.warehouse === (item.warehouse ?? ""),
          );
          return {
            ...item,
            warehouseId: row?.warehouseId,
            warehouse: row?.warehouse ?? item.warehouse,
          };
        });
        unmappedBarcodes = mapped.unmappedBarcodes;
      } else if (barcodeToChrtId.size > 0) {
        const mapped = stocksAllOneFromMap(barcodeToChrtId);
        const legacyId = resolveWarehouseIdByName("", warehouses, config.warehouseId);
        if (legacyId === undefined) {
          throw new Error("Не удалось определить склад для fallback amount=1");
        }
        items = mapped.items.map((i) => ({
          ...i,
          warehouse: "",
          warehouseId: legacyId,
        }));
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
        warehouse: i.warehouse,
        warehouseId: i.warehouseId,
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
    warehouseIds = [
      ...new Set(items.map((i) => i.warehouseId).filter((id): id is number => id !== undefined)),
    ];
    warehouseId = warehouseIds[0] ?? null;

    const failedSeed: FailedItem[] = [
      ...unmappedBarcodes.map((barcode) => ({
        barcode,
        reason: "нет chrtId в карточках WB",
      })),
      ...invalidRows.map((row) => ({
        barcode: row.raw.split(";")[0],
        reason: row.reason,
      })),
      ...unknownWarehouses.map((name) => ({
        reason: `неизвестный склад «${name}»`,
      })),
    ];

    patchRun({
      csvRows,
      toSend,
      stockSum,
      invalidRows: invalidRows.length,
      unmappedBarcodes,
      warehouseId,
      warehouseIds,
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
      failed: failedSeed,
      message: `2/3 Нормализация: к отправке ${toSend} на ${warehouseIds.length} склад(ов), битых ${invalidRows.length}, без chrtId ${unmappedBarcodes.length}`,
    });

    if (items.length === 0) {
      throw new Error("После нормализации нечего отправлять в WB");
    }

    patchRun({
      phase: "send",
      message: `3/3 Отправка в WB (${items.length} позиций, ${warehouseIds.length} склад(ов))…`,
      sendStep: {
        status: "running",
        at: nowIso(),
        warehouseId,
        updated: 0,
        retries: 0,
        error: null,
      },
    });

    const groups = groupItemsByWarehouse(items);
    warehouseResults = [];

    // Сначала «Основной», потом «Химки» — события Химки после того как marking уже в процессе
    const orderedIds = [...groups.keys()].sort((a, b) => {
      const la = groups.get(a)!.label.toLowerCase();
      const lb = groups.get(b)!.label.toLowerCase();
      const score = (label: string) => (label.includes("химк") ? 1 : 0);
      return score(la) - score(lb);
    });

    for (const id of orderedIds) {
      const group = groups.get(id)!;
      patchRun({
        message: `3/3 Отправка склада «${group.label}» (${group.items.length})…`,
        sendStep: {
          status: "running",
          at: nowIso(),
          warehouseId: id,
          updated: updatedCount,
          retries,
          error: null,
        },
      });
      const result = await sendWarehouseWithRetry(group.label, id, group.items);
      warehouseResults.push(result);
      retries = Math.max(retries, result.retries);
      if (result.ok) {
        updatedCount += result.updated;
      }
    }

    const success = warehouseResults.every((r) => r.ok);
    const lastFailed: FailedItem[] = warehouseResults
      .filter((r) => !r.ok)
      .map((r) => ({
        reason: `склад «${r.warehouse}» (#${r.warehouseId}): ${r.error}`,
      }));

    const failed: FailedItem[] = [...lastFailed, ...failedSeed];

    if (success) {
      stockItems = stockItems.map((s) =>
        s.status === "ready" || s.status === "rounded"
          ? { ...s, status: "sent" as const }
          : s,
      );
    } else {
      const failedWh = new Set(
        warehouseResults.filter((r) => !r.ok).map((r) => r.warehouseId),
      );
      stockItems = stockItems.map((s) => {
        if (s.status !== "ready" && s.status !== "rounded") return s;
        if (s.warehouseId !== undefined && failedWh.has(s.warehouseId)) {
          return {
            ...s,
            status: "failed" as const,
            reason:
              warehouseResults.find((r) => r.warehouseId === s.warehouseId)?.error ??
              "ошибка отправки в WB",
          };
        }
        if (s.warehouseId !== undefined && !failedWh.has(s.warehouseId)) {
          return { ...s, status: "sent" as const };
        }
        return s;
      });
    }

    finishRun({
      success,
      mode,
      csvRows,
      toSend,
      stockSum,
      updatedCount: success ? updatedCount : warehouseResults.reduce((s, r) => s + r.updated, 0),
      failed,
      invalidRows: invalidRows.length,
      unmappedBarcodes,
      retries,
      warehouseId,
      warehouseIds,
      warehouseResults,
      stockItems,
      phase: success ? "done" : "error",
      message: success
        ? `Готово: CSV прочитан, нормализован, в WB ушло ${updatedCount} на ${warehouseIds.length} склад(ов)`
        : `Отправка в WB не удалась (складов с ошибкой: ${lastFailed.length})`,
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
      info("Sync finished OK", { updatedCount, retries, mode, stockSum, warehouseIds });
    } else {
      logError("Sync finished with errors", { retries, warehouseResults });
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
      warehouseIds,
      warehouseResults,
      stockItems,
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
