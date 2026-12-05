import type { MapResult, StockRow, StockUpdateItem } from "./types.js";

export function mapRowsToStockItems(
  rows: StockRow[],
  barcodeToChrtId: Map<string, number>,
): MapResult {
  const items: StockUpdateItem[] = [];
  const unmappedBarcodes: string[] = [];

  for (const row of rows) {
    const chrtId = barcodeToChrtId.get(row.barcode);
    if (chrtId === undefined) {
      unmappedBarcodes.push(row.barcode);
      continue;
    }
    items.push({
      chrtId,
      sku: row.barcode,
      amount: row.amount,
      warehouse: row.warehouse,
    });
  }

  return { items, unmappedBarcodes };
}

export function stocksAllOne(
  barcodes: string[],
  barcodeToChrtId: Map<string, number>,
  warehouse = "",
): MapResult {
  const rows = barcodes.map((barcode) => ({ barcode, amount: 1, warehouse }));
  return mapRowsToStockItems(rows, barcodeToChrtId);
}

/** Если CSV неизвестен — всем chrtId из Content API ставим 1. */
export function stocksAllOneFromMap(barcodeToChrtId: Map<string, number>): MapResult {
  const items: StockUpdateItem[] = [];
  for (const [sku, chrtId] of barcodeToChrtId.entries()) {
    items.push({ chrtId, sku, amount: 1 });
  }
  return { items, unmappedBarcodes: [] };
}
