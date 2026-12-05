import { describe, expect, it } from "vitest";
import { chunk } from "../src/infra/wb/client.js";

describe("chunk", () => {
  it("режет массив на куски фиксированного размера", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("пустой массив → пустой результат", () => {
    expect(chunk([], 10)).toEqual([]);
  });

  it("size больше длины → один кусок", () => {
    expect(chunk(["a", "b"], 100)).toEqual([["a", "b"]]);
  });
});
