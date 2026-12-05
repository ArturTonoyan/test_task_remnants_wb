import type { Warehouse } from "./types.js";

/** Нормализация имени склада для матчинга CSV ↔ WB. */
export function normalizeWarehouseName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/склад/gi, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Сопоставить имя из CSV («Химки», «Основной») со складом WB
 * («Склад Химки», «Основной склад»).
 */
export function matchWarehouseByName(
  csvName: string,
  warehouses: Warehouse[],
): Warehouse | undefined {
  const needle = normalizeWarehouseName(csvName);
  if (!needle) return undefined;

  const active = warehouses.filter((w) => !w.isDeleting && !w.isProcessing);
  const pool = active.length > 0 ? active : warehouses;

  const exact = pool.find((w) => normalizeWarehouseName(w.name) === needle);
  if (exact) return exact;

  const includes = pool.find((w) => {
    const hay = normalizeWarehouseName(w.name);
    return hay.includes(needle) || needle.includes(hay);
  });
  return includes;
}

export function resolveWarehouseIdByName(
  csvName: string,
  warehouses: Warehouse[],
  preferredId?: number,
): number | undefined {
  if (!csvName.trim()) {
    if (preferredId && Number.isFinite(preferredId)) return preferredId;
    const fbs = warehouses.find((w) => w.deliveryType === 1 && !w.isDeleting && !w.isProcessing);
    const anyActive = warehouses.find((w) => !w.isDeleting && !w.isProcessing);
    return (fbs ?? anyActive ?? warehouses[0])?.id;
  }
  return matchWarehouseByName(csvName, warehouses)?.id;
}
