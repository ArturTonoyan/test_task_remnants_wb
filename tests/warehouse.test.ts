import { describe, expect, it } from "vitest";
import {
  matchWarehouseByName,
  normalizeWarehouseName,
  resolveWarehouseIdByName,
} from "../src/domain/warehouse.js";
import type { Warehouse } from "../src/domain/types.js";

const warehouses: Warehouse[] = [
  { id: 696858, name: "Склад Химки", deliveryType: 1 },
  { id: 956685, name: "Основной склад", deliveryType: 1 },
];

describe("warehouse matching", () => {
  it("нормализует имена", () => {
    expect(normalizeWarehouseName("Склад Химки")).toBe("химки");
    expect(normalizeWarehouseName("Основной склад")).toBe("основной");
    expect(normalizeWarehouseName("Химки")).toBe("химки");
  });

  it("матчит Химки и Основной", () => {
    expect(matchWarehouseByName("Химки", warehouses)?.id).toBe(696858);
    expect(matchWarehouseByName("Основной", warehouses)?.id).toBe(956685);
    expect(matchWarehouseByName("Склад Химки", warehouses)?.id).toBe(696858);
  });

  it("пустое имя → preferred / первый FBS", () => {
    expect(resolveWarehouseIdByName("", warehouses, 956685)).toBe(956685);
    expect(resolveWarehouseIdByName("", warehouses)).toBe(696858);
  });

  it("неизвестный склад → undefined", () => {
    expect(matchWarehouseByName("Питер", warehouses)).toBeUndefined();
  });
});
