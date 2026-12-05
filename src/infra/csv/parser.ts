import fs from "node:fs";
import type { CsvParseResult, InvalidRow, StockRow } from "../../domain/types.js";

export interface ParsedAmount {
  amount: number;
  /** Дробное значение округлено до целого (WB принимает только int). */
  rounded: boolean;
  original: string;
}

/**
 * WB API ждёт целое amount.
 * "12" → 12
 * "12,5" / "12.5" → 13 (округление), не ошибка
 * "н/д", "" → ошибка
 */
export function parseAmount(amountRaw: string):
  | { ok: true; value: ParsedAmount }
  | { ok: false; reason: string } {
  const raw = amountRaw.trim();
  if (!raw) {
    return { ok: false, reason: "пустой остаток" };
  }

  if (/^\d+$/.test(raw)) {
    return { ok: true, value: { amount: Number(raw), rounded: false, original: raw } };
  }

  // европейский/обычный десятичный: 12,5 или 12.5
  if (/^\d+[.,]\d+$/.test(raw)) {
    const n = Number(raw.replace(",", "."));
    if (!Number.isFinite(n) || n < 0) {
      return { ok: false, reason: `остаток вне диапазона: ${raw}` };
    }
    return {
      ok: true,
      value: { amount: Math.round(n), rounded: true, original: raw },
    };
  }

  if (/^-\d+([.,]\d+)?$/.test(raw)) {
    return { ok: false, reason: `остаток вне диапазона: ${raw}` };
  }

  return { ok: false, reason: `некорректный остаток: "${raw}"` };
}

export interface CsvParseResultExtended extends CsvParseResult {
  roundedRows: Array<{ barcode: string; warehouse: string; original: string; amount: number }>;
}

function rowKey(barcode: string, warehouse: string): string {
  return `${barcode}\0${warehouse}`;
}

function detectColumns(headerLine: string): {
  hasHeader: boolean;
  hasWarehouse: boolean;
} {
  const header = headerLine.trim().toLowerCase().replace(/^\ufeff/, "");
  const hasHeader = header.includes("баркод") || header.includes("barcode");
  if (!hasHeader) {
    return { hasHeader: false, hasWarehouse: false };
  }
  const parts = header.split(";").map((p) => p.trim());
  const hasWarehouse = parts.some((p) => p.includes("склад") || p === "warehouse");
  return { hasHeader: true, hasWarehouse };
}

export function parseStocksCsv(content: string): CsvParseResultExtended {
  const lines = content.split(/\r?\n/);
  const byKey = new Map<string, { barcode: string; warehouse: string; amount: number }>();
  const invalidRows: InvalidRow[] = [];
  const roundedRows: Array<{
    barcode: string;
    warehouse: string;
    original: string;
    amount: number;
  }> = [];

  let start = 0;
  let hasWarehouse = false;

  if (lines.length > 0) {
    const detected = detectColumns(lines[0]);
    if (detected.hasHeader) {
      start = 1;
      hasWarehouse = detected.hasWarehouse;
    } else {
      // без заголовка: 3 колонки → считаем формат с складом
      const sample = lines.find((l) => l.trim());
      if (sample && sample.split(";").length >= 3) {
        hasWarehouse = true;
      }
    }
  }

  for (let i = start; i < lines.length; i++) {
    const raw = lines[i];
    const lineNo = i + 1;
    if (!raw || !raw.trim()) continue;

    const parts = raw.split(";");
    const barcode = (parts[0] ?? "").trim();
    const warehouse = hasWarehouse ? (parts[1] ?? "").trim() : "";
    const amountRaw = hasWarehouse ? (parts[2] ?? "").trim() : (parts[1] ?? "").trim();

    if (!barcode) {
      invalidRows.push({ line: lineNo, raw, reason: "пустой баркод" });
      continue;
    }

    if (hasWarehouse && !warehouse) {
      invalidRows.push({ line: lineNo, raw, reason: "пустой склад" });
      byKey.set(rowKey(barcode, ""), { barcode, warehouse: "", amount: 0 });
      continue;
    }

    const parsed = parseAmount(amountRaw);
    if (!parsed.ok) {
      invalidRows.push({ line: lineNo, raw, reason: parsed.reason });
      byKey.set(rowKey(barcode, warehouse), { barcode, warehouse, amount: 0 });
      continue;
    }

    byKey.set(rowKey(barcode, warehouse), {
      barcode,
      warehouse,
      amount: parsed.value.amount,
    });
    if (parsed.value.rounded) {
      roundedRows.push({
        barcode,
        warehouse,
        original: parsed.value.original,
        amount: parsed.value.amount,
      });
    }
  }

  const rows: StockRow[] = [...byKey.values()].map((r) => ({
    barcode: r.barcode,
    warehouse: r.warehouse,
    amount: r.amount,
  }));

  return { rows, invalidRows, roundedRows };
}

export function readStocksCsv(filePath: string): CsvParseResultExtended {
  const content = fs.readFileSync(filePath, "utf8");
  return parseStocksCsv(content);
}
