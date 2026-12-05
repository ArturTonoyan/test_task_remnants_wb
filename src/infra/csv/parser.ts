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
  roundedRows: Array<{ barcode: string; original: string; amount: number }>;
}

export function parseStocksCsv(content: string): CsvParseResultExtended {
  const lines = content.split(/\r?\n/);
  const byBarcode = new Map<string, number>();
  const invalidRows: InvalidRow[] = [];
  const roundedRows: Array<{ barcode: string; original: string; amount: number }> = [];

  let start = 0;
  if (lines.length > 0) {
    const header = lines[0].trim().toLowerCase().replace(/^\ufeff/, "");
    if (header.includes("баркод") || header.includes("barcode")) {
      start = 1;
    }
  }

  for (let i = start; i < lines.length; i++) {
    const raw = lines[i];
    const lineNo = i + 1;
    if (!raw || !raw.trim()) continue;

    const parts = raw.split(";");
    const barcode = (parts[0] ?? "").trim();
    const amountRaw = (parts[1] ?? "").trim();

    if (!barcode) {
      invalidRows.push({ line: lineNo, raw, reason: "пустой баркод" });
      continue;
    }

    const parsed = parseAmount(amountRaw);
    if (!parsed.ok) {
      invalidRows.push({ line: lineNo, raw, reason: parsed.reason });
      byBarcode.set(barcode, 0);
      continue;
    }

    byBarcode.set(barcode, parsed.value.amount);
    if (parsed.value.rounded) {
      roundedRows.push({
        barcode,
        original: parsed.value.original,
        amount: parsed.value.amount,
      });
    }
  }

  const rows: StockRow[] = [...byBarcode.entries()].map(([barcode, amount]) => ({
    barcode,
    amount,
  }));

  return { rows, invalidRows, roundedRows };
}

export function readStocksCsv(filePath: string): CsvParseResultExtended {
  const content = fs.readFileSync(filePath, "utf8");
  return parseStocksCsv(content);
}
