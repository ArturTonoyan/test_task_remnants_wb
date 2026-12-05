import { beforeEach, describe, expect, it } from "vitest";
import {
  beginRun,
  finishRun,
  getLastKnownBarcodes,
  getState,
  isRunning,
  setLastKnownBarcodes,
} from "../src/services/state.js";

describe("state", () => {
  beforeEach(() => {
    // завершаем возможный висящий проход
    if (isRunning()) {
      finishRun({ success: false, message: "reset" });
    }
  });

  it("beginRun / finishRun обновляют снимок", () => {
    beginRun();
    expect(isRunning()).toBe(true);
    expect(getState().startedAt).toBeTruthy();
    expect(getState().message).toMatch(/выполняется/);

    finishRun({
      success: true,
      mode: "normal",
      updatedCount: 10,
      message: "ok",
      retries: 0,
      warehouseId: 1,
    });

    const s = getState();
    expect(isRunning()).toBe(false);
    expect(s.success).toBe(true);
    expect(s.updatedCount).toBe(10);
    expect(s.finishedAt).toBeTruthy();
  });

  it("getState возвращает копии массивов", () => {
    finishRun({
      success: true,
      failed: [{ reason: "x" }],
      unmappedBarcodes: ["1"],
      message: "ok",
    });
    const a = getState();
    a.failed.push({ reason: "mutated" });
    a.unmappedBarcodes.push("2");
    expect(getState().failed).toHaveLength(1);
    expect(getState().unmappedBarcodes).toEqual(["1"]);
  });

  it("запоминает lastKnownBarcodes", () => {
    setLastKnownBarcodes(["a", "b"]);
    expect(getLastKnownBarcodes()).toEqual(["a", "b"]);
    setLastKnownBarcodes([]);
    expect(getLastKnownBarcodes()).toEqual(["a", "b"]);
  });
});
