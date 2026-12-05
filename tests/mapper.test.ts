import { describe, expect, it } from "vitest";
import {
  mapRowsToStockItems,
  stocksAllOne,
  stocksAllOneFromMap,
} from "../src/domain/mapper.js";

describe("mapper", () => {
  const map = new Map<string, number>([
    ["111", 1001],
    ["222", 1002],
  ]);

  it("маппит известные баркоды и собирает unmapped", () => {
    const result = mapRowsToStockItems(
      [
        { barcode: "111", amount: 5, warehouse: "Химки" },
        { barcode: "999", amount: 1, warehouse: "Химки" },
        { barcode: "222", amount: 0, warehouse: "Основной" },
      ],
      map,
    );

    expect(result.items).toEqual([
      { chrtId: 1001, sku: "111", amount: 5, warehouse: "Химки" },
      { chrtId: 1002, sku: "222", amount: 0, warehouse: "Основной" },
    ]);
    expect(result.unmappedBarcodes).toEqual(["999"]);
  });

  it("stocksAllOne ставит amount=1", () => {
    const result = stocksAllOne(["111", "999"], map, "Химки");
    expect(result.items).toEqual([
      { chrtId: 1001, sku: "111", amount: 1, warehouse: "Химки" },
    ]);
    expect(result.unmappedBarcodes).toEqual(["999"]);
  });

  it("stocksAllOneFromMap покрывает всю карту amount=1", () => {
    const result = stocksAllOneFromMap(map);
    expect(result.unmappedBarcodes).toEqual([]);
    expect(result.items).toHaveLength(2);
    expect(result.items.every((i) => i.amount === 1)).toBe(true);
  });
});
