import { config } from "../../config/index.js";
import { wbRequest } from "./client.js";

export interface WbNewOrder {
  id: number;
  article?: string;
  skus?: string[];
  warehouseId?: number;
  chrtId?: number;
  nmId?: number;
  requiredMeta?: string[];
  optionalMeta?: string[];
  cargoType?: number;
  deliveryType?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getNewOrders(): Promise<WbNewOrder[]> {
  const url = `${config.marketplaceApi}/api/v3/orders/new`;
  let lastStatus = 0;
  let lastData: unknown = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const { status, data, headers } = await wbRequest<{ orders?: WbNewOrder[] }>("GET", url);
    lastStatus = status;
    lastData = data;
    if (status >= 200 && status < 300) {
      return data?.orders ?? [];
    }
    // 429 / 503 — временные сбои учебного контура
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

  if (lastStatus === 429) {
    throw Object.assign(new Error("WB rate limit on orders/new"), {
      rateLimited: true,
      status: lastStatus,
      data: lastData,
    });
  }
  if (lastStatus === 502 || lastStatus === 503 || lastStatus === 504) {
    throw Object.assign(
      new Error(`Не удалось получить новые заказы: HTTP ${lastStatus} ${JSON.stringify(lastData)}`),
      { transient: true, status: lastStatus, data: lastData },
    );
  }
  throw new Error(`Не удалось получить новые заказы: HTTP ${lastStatus} ${JSON.stringify(lastData)}`);
}

export async function createSupply(name: string): Promise<string> {
  const url = `${config.marketplaceApi}/api/v3/supplies`;
  let lastStatus = 0;
  let lastData: unknown = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const { status, data, headers } = await wbRequest<{ id?: string }>("POST", url, { name });
    lastStatus = status;
    lastData = data;
    if ((status === 201 || (status >= 200 && status < 300)) && data?.id) {
      return data.id;
    }
    if (status === 429) {
      const retryAfterRaw = headers["retry-after"];
      const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
      const waitMs = Number.isFinite(retryAfterSec)
        ? Math.max(2000, retryAfterSec * 1000)
        : 5_000 * (attempt + 1);
      await sleep(waitMs);
      continue;
    }
    break;
  }

  if (lastStatus === 429) {
    throw Object.assign(new Error("WB rate limit on supplies"), {
      rateLimited: true,
      status: lastStatus,
      data: lastData,
    });
  }
  throw new Error(`Не удалось создать поставку: HTTP ${lastStatus} ${JSON.stringify(lastData)}`);
}

async function patchWithRetry(
  url: string,
  body?: unknown,
  attempts = 5,
): Promise<{ status: number; data: unknown }> {
  let lastStatus = 0;
  let lastData: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const { status, data, headers } = await wbRequest(
      "PATCH",
      url,
      body,
    );
    lastStatus = status;
    lastData = data;
    if (status === 204 || (status >= 200 && status < 300)) {
      return { status, data };
    }
    if (status === 429) {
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
  return { status: lastStatus, data: lastData };
}

/**
 * Добавить заказы в поставку (до 100).
 * Пробуем marketplace batch → v3 batch → по одному orderId.
 */
export async function addOrdersToSupply(
  supplyId: string,
  orderIds: number[],
): Promise<{ ok: boolean; status: number; data: unknown }> {
  if (orderIds.length === 0) {
    return { ok: true, status: 204, data: null };
  }

  const enc = encodeURIComponent(supplyId);
  const batchMarketplace = `${config.marketplaceApi}/api/marketplace/v3/supplies/${enc}/orders`;
  const batch = await patchWithRetry(batchMarketplace, { orders: orderIds });
  if (batch.status === 204 || (batch.status >= 200 && batch.status < 300)) {
    return { ok: true, status: batch.status, data: batch.data };
  }

  const batchV3 = `${config.marketplaceApi}/api/v3/supplies/${enc}/orders`;
  const alt = await patchWithRetry(batchV3, { orders: orderIds });
  if (alt.status === 204 || (alt.status >= 200 && alt.status < 300)) {
    return { ok: true, status: alt.status, data: alt.data };
  }

  // по одному: PATCH /api/v3/supplies/{supplyId}/orders/{orderId}
  for (const orderId of orderIds) {
    const oneUrl = `${config.marketplaceApi}/api/v3/supplies/${enc}/orders/${orderId}`;
    const one = await patchWithRetry(oneUrl);
    if (!(one.status === 204 || (one.status >= 200 && one.status < 300))) {
      return { ok: false, status: one.status, data: one.data };
    }
  }
  return { ok: true, status: 204, data: null };
}

export async function attachSgtin(
  orderId: number,
  sgtins: string[],
): Promise<{ ok: boolean; status: number; data: unknown; rateLimited?: boolean }> {
  const url = `${config.marketplaceApi}/api/v3/orders/${orderId}/meta/sgtin`;
  let lastStatus = 0;
  let lastData: unknown = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const { status, data, headers } = await wbRequest("PUT", url, { sgtins });
    lastStatus = status;
    lastData = data;
    if (status === 204 || (status >= 200 && status < 300)) {
      return { ok: true, status, data };
    }
    if (status === 429) {
      const retryAfterRaw = headers["retry-after"];
      const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
      const waitMs = Number.isFinite(retryAfterSec)
        ? Math.max(1000, retryAfterSec * 1000)
        : Math.min(30_000, 3_000 * 2 ** attempt);
      await sleep(waitMs);
      continue;
    }
    break;
  }

  return {
    ok: false,
    status: lastStatus,
    data: lastData,
    rateLimited: lastStatus === 429,
  };
}

export function isMarkedArticle(
  article: string | undefined,
  markedArticles: string[],
): boolean {
  if (!article) return false;
  const set = new Set(markedArticles.map((a) => a.trim().toUpperCase()));
  return set.has(article.trim().toUpperCase());
}

export function orderNeedsSgtin(order: WbNewOrder): boolean {
  const meta = [...(order.requiredMeta ?? []), ...(order.optionalMeta ?? [])];
  return meta.map((m) => m.toLowerCase()).includes("sgtin");
}
