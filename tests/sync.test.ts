import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ctx = vi.hoisted(() => ({
  csvPath: "",
  maxRetries: 1,
  batchSize: 2,
  concurrency: 2,
  staleFileHours: 1,
  warehouseId: undefined as number | undefined,
}));

vi.mock("../src/config/index.js", () => ({
  config: {
    get stocksCsvPath() {
      return ctx.csvPath;
    },
    get maxRetries() {
      return ctx.maxRetries;
    },
    get batchSize() {
      return ctx.batchSize;
    },
    get concurrency() {
      return ctx.concurrency;
    },
    get staleFileHours() {
      return ctx.staleFileHours;
    },
    get warehouseId() {
      return ctx.warehouseId;
    },
  },
}));

vi.mock("../src/infra/logger.js", () => ({
  info: vi.fn(),
  error: vi.fn(),
  currentLogPath: () => "/tmp/test-http.log",
  logHttp: vi.fn(),
}));

vi.mock("../src/infra/wb/client.js", async () => {
  const actual = await vi.importActual<typeof import("../src/infra/wb/client.js")>(
    "../src/infra/wb/client.js",
  );
  return {
    ...actual,
    resolveWarehouseId: vi.fn(),
    buildBarcodeToChrtIdMap: vi.fn(),
    updateStocksBatch: vi.fn(),
  };
});

import {
  buildBarcodeToChrtIdMap,
  resolveWarehouseId,
  updateStocksBatch,
} from "../src/infra/wb/client.js";
import { getState, setLastKnownBarcodes } from "../src/services/state.js";
import { runSyncOnce } from "../src/services/sync.js";

const mockedResolveWarehouseId = vi.mocked(resolveWarehouseId);
const mockedBuildMap = vi.mocked(buildBarcodeToChrtIdMap);
const mockedUpdate = vi.mocked(updateStocksBatch);

describe("runSyncOnce", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wb-stocks-"));
    ctx.csvPath = path.join(tmpDir, "stocks.csv");
    ctx.maxRetries = 1;
    ctx.batchSize = 2;
    ctx.concurrency = 2;
    ctx.staleFileHours = 1;
    ctx.warehouseId = undefined;

    mockedResolveWarehouseId.mockResolvedValue(696858);
    mockedBuildMap.mockResolvedValue(
      new Map([
        ["111", 1001],
        ["222", 1002],
        ["333", 1003],
      ]),
    );
    mockedUpdate.mockResolvedValue({ ok: true, status: 204, data: null, mode: "chrtId" });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.clearAllMocks();
  });

  it("успешно отправляет остатки из свежего CSV", async () => {
    fs.writeFileSync(ctx.csvPath, "баркод;остаток\n111;5\n222;7\n333;1\n", "utf8");

    const ok = await runSyncOnce();
    expect(ok).toBe(true);

    const state = getState();
    expect(state.success).toBe(true);
    expect(state.mode).toBe("normal");
    expect(state.updatedCount).toBe(3);
    expect(state.warehouseId).toBe(696858);
    expect(mockedUpdate).toHaveBeenCalled();

    const sentAmounts = mockedUpdate.mock.calls.flatMap(
      (call) => (call[1] as { amount: number }[]).map((i) => i.amount),
    );
    expect(sentAmounts.sort()).toEqual([1, 5, 7]);
  });

  it("несмапленный баркод не роняет проход, но попадает в failed", async () => {
    fs.writeFileSync(ctx.csvPath, "баркод;остаток\n111;5\n999;3\n", "utf8");

    const ok = await runSyncOnce();
    expect(ok).toBe(true);
    expect(getState().updatedCount).toBe(1);
    expect(getState().unmappedBarcodes).toContain("999");
    expect(getState().failed.some((f) => f.barcode === "999")).toBe(true);
  });

  it("при ошибке батча делает полный retry", async () => {
    fs.writeFileSync(ctx.csvPath, "баркод;остаток\n111;1\n222;2\n", "utf8");
    ctx.maxRetries = 2;

    mockedUpdate
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        data: { error: "boom" },
        mode: "chrtId",
      })
      .mockResolvedValue({ ok: true, status: 204, data: null, mode: "chrtId" });

    const ok = await runSyncOnce();
    expect(ok).toBe(true);
    expect(getState().retries).toBeGreaterThanOrEqual(1);
    expect(mockedUpdate.mock.calls.length).toBeGreaterThan(1);
  });

  it("missing файл → amount=1 по lastKnownBarcodes", async () => {
    setLastKnownBarcodes(["111", "222"]);
    // файла нет
    expect(fs.existsSync(ctx.csvPath)).toBe(false);

    const ok = await runSyncOnce();
    expect(ok).toBe(true);
    expect(getState().mode).toBe("missing");

    const amounts = mockedUpdate.mock.calls.flatMap(
      (call) => (call[1] as { amount: number }[]).map((i) => i.amount),
    );
    expect(amounts.every((a) => a === 1)).toBe(true);
    expect(amounts.length).toBe(2);
  });

  it("stale файл → amount=1", async () => {
    fs.writeFileSync(ctx.csvPath, "баркод;остаток\n111;99\n222;88\n", "utf8");
    setLastKnownBarcodes(["111", "222"]);
    const old = Date.now() - 3 * 60 * 60 * 1000;
    fs.utimesSync(ctx.csvPath, new Date(old), new Date(old));

    const ok = await runSyncOnce();
    expect(ok).toBe(true);
    expect(getState().mode).toBe("stale");

    const amounts = mockedUpdate.mock.calls.flatMap(
      (call) => (call[1] as { amount: number }[]).map((i) => i.amount),
    );
    expect(amounts.every((a) => a === 1)).toBe(true);
  });
});
