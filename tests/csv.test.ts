import { describe, expect, it } from "vitest";
import { parseStocksCsv } from "../src/infra/csv/parser.js";

describe("parseStocksCsv", () => {
  it("парсит валидные строки и пропускает заголовок (legacy)", () => {
    const result = parseStocksCsv("баркод;остаток\n111;10\n222;0\n");
    expect(result.rows).toEqual([
      { barcode: "111", warehouse: "", amount: 10 },
      { barcode: "222", warehouse: "", amount: 0 },
    ]);
    expect(result.invalidRows).toEqual([]);
  });

  it("парсит формат с колонкой склад", () => {
    const result = parseStocksCsv(
      "баркод;склад;остаток\n111;Основной;10\n222;Химки;5\n111;Химки;7\n",
    );
    expect(result.rows).toEqual(
      expect.arrayContaining([
        { barcode: "111", warehouse: "Основной", amount: 10 },
        { barcode: "222", warehouse: "Химки", amount: 5 },
        { barcode: "111", warehouse: "Химки", amount: 7 },
      ]),
    );
    expect(result.rows).toHaveLength(3);
  });

  it("при дубликате баркод+склад берёт последнее значение", () => {
    const result = parseStocksCsv("баркод;склад;остаток\n111;Химки;1\n111;Химки;42\n");
    expect(result.rows).toEqual([{ barcode: "111", warehouse: "Химки", amount: 42 }]);
  });

  it("понимает английский заголовок barcode", () => {
    const result = parseStocksCsv("barcode;stock\n333;5\n");
    expect(result.rows).toEqual([{ barcode: "333", warehouse: "", amount: 5 }]);
  });

  it("невалидный остаток → amount 0 и invalidRows", () => {
    const result = parseStocksCsv("баркод;остаток\n111;н/д\n222;-3\n333;\n");
    expect(result.rows).toContainEqual({ barcode: "111", warehouse: "", amount: 0 });
    expect(result.rows).toContainEqual({ barcode: "222", warehouse: "", amount: 0 });
    expect(result.invalidRows.length).toBeGreaterThanOrEqual(2);
  });

  it("дробный остаток 12,5 округляет до целого (WB принимает int)", () => {
    const result = parseStocksCsv("баркод;остаток\n111;12,5\n222;10.4\n");
    expect(result.rows).toContainEqual({ barcode: "111", warehouse: "", amount: 13 });
    expect(result.rows).toContainEqual({ barcode: "222", warehouse: "", amount: 10 });
    expect(result.invalidRows).toEqual([]);
    expect(result.roundedRows.length).toBe(2);
  });

  it("пустые строки игнорирует", () => {
    const result = parseStocksCsv("баркод;остаток\n\n111;7\n\n");
    expect(result.rows).toEqual([{ barcode: "111", warehouse: "", amount: 7 }]);
  });

  it("пустой баркод только в invalidRows", () => {
    const result = parseStocksCsv("баркод;остаток\n;5\n");
    expect(result.rows).toEqual([]);
    expect(result.invalidRows[0]?.reason).toMatch(/пустой баркод/);
  });

  it("пустой склад в формате с колонкой → invalid", () => {
    const result = parseStocksCsv("баркод;склад;остаток\n111;;5\n");
    expect(result.invalidRows[0]?.reason).toMatch(/пустой склад/);
  });
});
