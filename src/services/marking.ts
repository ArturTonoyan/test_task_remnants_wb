import { config } from "../config/index.js";
import type { MarkingOrderResult, MarkingSnapshot } from "../domain/types.js";
import { MarkingCodePool } from "../infra/marks/codes.js";
import { error as logError, info } from "../infra/logger.js";
import {
  addOrdersToSupply,
  attachSgtin,
  createSupply,
  getNewOrders,
  isMarkedArticle,
  orderNeedsSgtin,
  type WbNewOrder,
} from "../infra/wb/orders.js";
import { emptyMarkingSnapshot, setMarkingSnapshot } from "./state.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nowIso(): string {
  return new Date().toISOString();
}

function selectTargetOrders(orders: WbNewOrder[]): WbNewOrder[] {
  return orders.filter((o) => {
    if (isMarkedArticle(o.article, config.markedArticles)) return true;
    // на случай если article пустой, но meta уже требует sgtin и sku из наших карточек —
    // оставляем только явный article match + meta sgtin для marked articles path
    return false;
  });
}

async function ensureSupply(
  pool: MarkingCodePool,
  warehouseId: number,
): Promise<string> {
  const existing = pool.getSupplyId(warehouseId);
  if (existing) return existing;
  const name = `marked-TS-${warehouseId}-${new Date().toISOString().slice(0, 16)}`;

  let lastErr: unknown;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const id = await createSupply(name);
      pool.setSupplyId(warehouseId, id);
      info("Created marking supply", { warehouseId, supplyId: id, name });
      return id;
    } catch (err) {
      lastErr = err;
      const rateLimited = Boolean((err as { rateLimited?: boolean })?.rateLimited);
      const message = err instanceof Error ? err.message : String(err);
      if (rateLimited || /429|rate limit|too many/i.test(message)) {
        const wait = 5_000 * (attempt + 1);
        info("createSupply rate limited, backoff", { attempt, wait });
        await sleep(wait);
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function runMarkingOnce(
  pool?: MarkingCodePool,
): Promise<MarkingSnapshot> {
  const startedAt = nowIso();
  const codePool =
    pool ?? MarkingCodePool.fromFile(config.markingCodesPath, config.markingStatePath);

  const snap: MarkingSnapshot = {
    ...emptyMarkingSnapshot(),
    startedAt,
    message: "Обработка маркированных заданий…",
    codesLeft: codePool.codesLeft,
  };
  setMarkingSnapshot(snap);

  try {
    info("Marking pass started", {
      codesLeft: codePool.codesLeft,
      articles: config.markedArticles,
    });

    let orders: WbNewOrder[] = [];
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        orders = await getNewOrders();
        break;
      } catch (err) {
        const rateLimited = Boolean((err as { rateLimited?: boolean })?.rateLimited);
        const transient = Boolean((err as { transient?: boolean })?.transient);
        if ((rateLimited || transient) && attempt < 4) {
          info("orders/new temporary error, backoff", {
            attempt,
            rateLimited,
            transient,
          });
          await sleep(5_000 * (attempt + 1));
          continue;
        }
        throw err;
      }
    }

    const targets = selectTargetOrders(orders);
    // также подхватим заказы с sgtin в meta, если article совпал уже выше
    const withMetaHint = orders.filter(
      (o) =>
        !targets.some((t) => t.id === o.id) &&
        orderNeedsSgtin(o) &&
        isMarkedArticle(o.article, config.markedArticles),
    );
    const allTargets = [...targets, ...withMetaHint];

    snap.ordersSeen = orders.length;
    snap.ordersTarget = allTargets.length;
    snap.codesLeft = codePool.codesLeft;
    snap.message =
      allTargets.length === 0
        ? `Новых маркированных заданий нет (всего new: ${orders.length})`
        : `Найдено маркированных заданий: ${allTargets.length}`;
    setMarkingSnapshot({ ...snap });

    if (allTargets.length === 0) {
      snap.success = true;
      snap.finishedAt = nowIso();
      setMarkingSnapshot(snap);
      info("Marking pass OK — nothing to do", { ordersSeen: orders.length });
      return snap;
    }

    const byWarehouse = new Map<number, WbNewOrder[]>();
    for (const order of allTargets) {
      const wh = order.warehouseId;
      if (wh === undefined) {
        snap.results.push({
          orderId: order.id,
          article: order.article ?? "",
          warehouseId: 0,
          supplyId: null,
          sgtinAttached: false,
          sku: order.skus?.[0],
          error: "у заказа нет warehouseId",
        });
        continue;
      }
      const list = byWarehouse.get(wh) ?? [];
      list.push(order);
      byWarehouse.set(wh, list);
    }

    const supplies: string[] = [];
    let attached = 0;

    for (const [warehouseId, whOrders] of byWarehouse) {
      let supplyId: string;
      try {
        supplyId = await ensureSupply(codePool, warehouseId);
        if (!supplies.includes(supplyId)) supplies.push(supplyId);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        for (const order of whOrders) {
          snap.results.push({
            orderId: order.id,
            article: order.article ?? "",
            warehouseId,
            supplyId: null,
            sgtinAttached: false,
            sku: order.skus?.[0],
            error: `поставка: ${message}`,
          });
        }
        continue;
      }

      // добавляем только те, кому ещё не закреплён код (или все — идемпотентно по пулу)
      const toAdd = whOrders.filter((o) => !codePool.getAttachedCode(o.id));
      if (toAdd.length > 0) {
        const addResult = await addOrdersToSupply(
          supplyId,
          toAdd.map((o) => o.id),
        );
        if (!addResult.ok) {
          for (const order of toAdd) {
            snap.results.push({
              orderId: order.id,
              article: order.article ?? "",
              warehouseId,
              supplyId,
              sgtinAttached: false,
              sku: order.skus?.[0],
              error: `не удалось добавить в поставку: HTTP ${addResult.status}`,
            });
          }
          continue;
        }
      }

      for (const order of whOrders) {
        const result: MarkingOrderResult = {
          orderId: order.id,
          article: order.article ?? "",
          warehouseId,
          supplyId,
          sgtinAttached: false,
          sku: order.skus?.[0],
        };

        if (codePool.getAttachedCode(order.id)) {
          // уже закрепляли ранее — считаем ok
          result.sgtinAttached = true;
          attached += 1;
          snap.results.push(result);
          continue;
        }

        const code = codePool.allocate(order.id, order.skus ?? []);
        if (!code) {
          result.error = "нет свободных кодов маркировки";
          snap.results.push(result);
          continue;
        }

        const put = await attachSgtin(order.id, [code.raw]);
        if (!put.ok) {
          codePool.release(order.id);
          result.error = `sgtin HTTP ${put.status}: ${JSON.stringify(put.data)}`.slice(0, 200);
          snap.results.push(result);
          continue;
        }

        result.sgtinAttached = true;
        attached += 1;
        snap.results.push(result);
        info("Attached sgtin", {
          orderId: order.id,
          article: order.article,
          supplyId,
          gtin: code.gtin,
        });
      }
    }

    snap.attached = attached;
    snap.supplies = supplies;
    snap.codesLeft = codePool.codesLeft;
    snap.success = snap.results.every((r) => r.sgtinAttached || !r.error?.includes("поставка"));
    // успех: все целевые получили код, либо нет кодов/временные ошибки — не валим весь сервис
    const hardFail = snap.results.some((r) => r.error?.startsWith("поставка:"));
    snap.success = !hardFail && snap.results.filter((r) => !r.sgtinAttached).length === 0;
    if (snap.results.some((r) => !r.sgtinAttached)) {
      // частичный успех — не роняем цикл
      snap.success = true;
      snap.message = `Маркировка: закреплено ${attached}/${allTargets.length}, кодов осталось ${snap.codesLeft}`;
    } else {
      snap.message = `Маркировка OK: закреплено ${attached}, поставки: ${supplies.join(", ") || "—"}`;
    }
    snap.finishedAt = nowIso();
    setMarkingSnapshot(snap);
    info("Marking pass finished", {
      attached,
      targets: allTargets.length,
      supplies,
      codesLeft: snap.codesLeft,
    });
    return snap;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logError("Marking pass failed", { message });
    snap.success = false;
    snap.error = message;
    snap.message = `Ошибка маркировки: ${message}`;
    snap.finishedAt = nowIso();
    snap.codesLeft = codePool.codesLeft;
    setMarkingSnapshot(snap);
    return snap;
  }
}
