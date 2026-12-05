import { config } from "../../config/index.js";
import type { StockUpdateItem, Warehouse } from "../../domain/types.js";
import { resolveWarehouseIdByName } from "../../domain/warehouse.js";
import { logHttp } from "../logger.js";

type StockIdMode = "chrtId" | "sku";

let rateChain: Promise<void> = Promise.resolve();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Глобальная очередь запросов: следующий стартует только после
 * завершения предыдущего + REQUEST_INTERVAL_MS (защита от 429).
 */
export async function wbRequest<T = unknown>(
  method: string,
  url: string,
  body?: unknown,
): Promise<{ status: number; data: T; headers: Record<string, string> }> {
  const requestHeaders: Record<string, string> = {
    Authorization: config.token,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  const exec = rateChain.then(async () => {
    const started = Date.now();
    try {
      const response = await fetch(url, {
        method,
        headers: requestHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
      });

      const responseHeaders: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value;
      });

      const text = await response.text();
      let data: unknown = text;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      } else {
        data = null;
      }

      logHttp({
        method,
        url,
        requestHeaders,
        requestBody: body,
        status: response.status,
        responseHeaders,
        responseBody: data,
        durationMs: Date.now() - started,
      });

      return { status: response.status, data: data as T, headers: responseHeaders };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logHttp({
        method,
        url,
        requestHeaders,
        requestBody: body,
        error: message,
        durationMs: Date.now() - started,
      });
      throw err;
    } finally {
      if (config.requestIntervalMs > 0) {
        await sleep(config.requestIntervalMs);
      }
    }
  });

  rateChain = exec.then(
    () => undefined,
    () => undefined,
  );

  return exec;
}

export async function listWarehouses(): Promise<Warehouse[]> {
  const url = `${config.marketplaceApi}/api/v3/warehouses`;
  let lastStatus = 0;
  let lastData: unknown = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const { status, data, headers } = await wbRequest<Warehouse[]>("GET", url);
    lastStatus = status;
    lastData = data;
    if (status >= 200 && status < 300) {
      if (!Array.isArray(data)) {
        throw new Error(`Неожиданный ответ списка складов WB: ${JSON.stringify(data)}`);
      }
      return data;
    }
    if (status === 429 || status === 502 || status === 503 || status === 504) {
      const retryAfterRaw = headers["retry-after"];
      const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
      const waitMs = Number.isFinite(retryAfterSec)
        ? Math.max(2000, retryAfterSec * 1000)
        : 4_000 * (attempt + 1);
      await sleep(waitMs);
      continue;
    }
    break;
  }

  throw new Error(
    `Не удалось получить склады WB: HTTP ${lastStatus} ${JSON.stringify(lastData)}`,
  );
}

export async function resolveWarehouseId(preferred?: number): Promise<number> {
  if (preferred && Number.isFinite(preferred)) {
    return preferred;
  }

  const warehouses = await listWarehouses();
  if (warehouses.length === 0) {
    throw new Error("У продавца нет складов в WB");
  }

  const fbs = warehouses.find((w) => w.deliveryType === 1 && !w.isDeleting && !w.isProcessing);
  const anyActive = warehouses.find((w) => !w.isDeleting && !w.isProcessing);
  const chosen = fbs ?? anyActive ?? warehouses[0];
  return chosen.id;
}

/** Карта имя CSV → warehouseId WB. */
export async function buildWarehouseNameToIdMap(
  preferredLegacyId?: number,
): Promise<Map<string, number>> {
  const warehouses = await listWarehouses();
  if (warehouses.length === 0) {
    throw new Error("У продавца нет складов в WB");
  }
  const map = new Map<string, number>();
  for (const w of warehouses) {
    map.set(w.name, w.id);
  }
  // legacy пустое имя → preferred / первый FBS
  const legacyId = resolveWarehouseIdByName("", warehouses, preferredLegacyId);
  if (legacyId !== undefined) {
    map.set("", legacyId);
  }
  return map;
}

export function resolveCsvWarehouseId(
  csvName: string,
  warehouses: Warehouse[],
  preferredLegacyId?: number,
): number | undefined {
  return resolveWarehouseIdByName(csvName, warehouses, preferredLegacyId);
}

interface CardsCursor {
  updatedAt?: string;
  nmID?: number;
  total?: number;
}

interface CardsListResponse {
  cards?: Array<{
    nmID?: number;
    sizes?: Array<{
      chrtID?: number;
      chrtId?: number;
      skus?: string[];
    }>;
  }>;
  cursor?: CardsCursor;
}

export async function buildBarcodeToChrtIdMap(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  let updatedAt: string | undefined;
  let nmID: number | undefined;
  let guard = 0;

  while (guard < 500) {
    guard += 1;
    const url = `${config.contentApi}/content/v2/get/cards/list`;
    const body = {
      settings: {
        cursor: {
          limit: 100,
          ...(updatedAt ? { updatedAt } : {}),
          ...(nmID !== undefined ? { nmID } : {}),
        },
        filter: {
          withPhoto: -1,
        },
      },
    };

    const { status, data } = await wbRequest<CardsListResponse>("POST", url, body);
    if (status < 200 || status >= 300) {
      throw new Error(`Не удалось загрузить карточки товаров: HTTP ${status} ${JSON.stringify(data)}`);
    }

    const cards = data?.cards ?? [];
    for (const card of cards) {
      for (const size of card.sizes ?? []) {
        const chrtId = size.chrtID ?? size.chrtId;
        if (chrtId === undefined) continue;
        for (const sku of size.skus ?? []) {
          if (sku) map.set(String(sku), chrtId);
        }
      }
    }

    const next = data?.cursor;
    const got = cards.length;
    if (!next || got === 0 || got < 100) break;

    if (next.updatedAt === updatedAt && next.nmID === nmID) break;
    updatedAt = next.updatedAt;
    nmID = next.nmID;
    if (!updatedAt && nmID === undefined) break;
  }

  return map;
}

function toPayload(items: StockUpdateItem[], mode: StockIdMode): { stocks: StockUpdateItem[] } {
  if (mode === "chrtId") {
    return {
      stocks: items.map((item) => ({
        chrtId: item.chrtId,
        amount: item.amount,
      })),
    };
  }
  return {
    stocks: items.map((item) => ({
      sku: item.sku,
      amount: item.amount,
    })),
  };
}

export async function updateStocksBatch(
  warehouseId: number,
  items: StockUpdateItem[],
  mode: StockIdMode = "chrtId",
): Promise<{
  ok: boolean;
  status: number;
  data: unknown;
  mode: StockIdMode;
  rateLimited?: boolean;
}> {
  const url = `${config.marketplaceApi}/api/v3/stocks/${warehouseId}`;
  const body = toPayload(items, mode);

  let lastStatus = 0;
  let lastData: unknown = null;
  let lastMode: StockIdMode = mode;

  for (let attempt = 0; attempt < 5; attempt++) {
    const { status, data, headers } = await wbRequest("PUT", url, body);
    lastStatus = status;
    lastData = data;
    lastMode = mode;

    if (status === 204 || (status >= 200 && status < 300)) {
      return { ok: true, status, data, mode };
    }

    if (mode === "chrtId" && status === 400) {
      const hasSku = items.every((i) => i.sku);
      if (hasSku) {
        return updateStocksBatch(warehouseId, items, "sku");
      }
    }

    if (status === 429) {
      const retryAfterRaw = headers["retry-after"];
      const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
      const waitMs = Number.isFinite(retryAfterSec)
        ? Math.max(1000, retryAfterSec * 1000)
        : Math.min(60_000, 5_000 * 2 ** attempt);
      await sleep(waitMs);
      continue;
    }

    break;
  }

  return {
    ok: false,
    status: lastStatus,
    data: lastData,
    mode: lastMode,
    rateLimited: lastStatus === 429,
  };
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}
