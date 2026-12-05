import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ctx = vi.hoisted(() => ({
  codesPath: "",
  statePath: "",
  articles: ["TS-0195", "TS-0250"],
}));

vi.mock("../src/config/index.js", () => ({
  config: {
    get markingCodesPath() {
      return ctx.codesPath;
    },
    get markingStatePath() {
      return ctx.statePath;
    },
    get markedArticles() {
      return ctx.articles;
    },
  },
}));

vi.mock("../src/infra/logger.js", () => ({
  info: vi.fn(),
  error: vi.fn(),
}));

vi.mock("../src/infra/wb/orders.js", () => ({
  getNewOrders: vi.fn(),
  createSupply: vi.fn(),
  addOrdersToSupply: vi.fn(),
  attachSgtin: vi.fn(),
  isMarkedArticle: vi.fn((article: string, list: string[]) =>
    list.map((a) => a.toUpperCase()).includes(String(article || "").toUpperCase()),
  ),
  orderNeedsSgtin: vi.fn(() => false),
}));

import {
  addOrdersToSupply,
  attachSgtin,
  createSupply,
  getNewOrders,
} from "../src/infra/wb/orders.js";
import { parseMarkingCodes, MarkingCodePool } from "../src/infra/marks/codes.js";
import { runMarkingOnce } from "../src/services/marking.js";

const mockedOrders = vi.mocked(getNewOrders);
const mockedCreate = vi.mocked(createSupply);
const mockedAdd = vi.mocked(addOrdersToSupply);
const mockedSgtin = vi.mocked(attachSgtin);

const SAMPLE = [
  "010205245375882121d65LHcOrQ1O2M\u001d93EGUH",
  "0102072508844545214D9qvA4WXngnM\u001d93cqCM",
  "010209148640581421GMPSDXPMtayIh\u001d93CnYj",
].join("\n");

describe("runMarkingOnce", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "marking-"));
    ctx.codesPath = path.join(tmpDir, "codes.txt");
    ctx.statePath = path.join(tmpDir, "state.json");
    fs.writeFileSync(ctx.codesPath, SAMPLE, "utf8");

    mockedOrders.mockResolvedValue([]);
    mockedCreate.mockResolvedValue("WB-GI-TEST");
    mockedAdd.mockResolvedValue({ ok: true, status: 204, data: null });
    mockedSgtin.mockResolvedValue({ ok: true, status: 204, data: null });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    vi.clearAllMocks();
  });

  it("игнорирует чужие артикулы", async () => {
    mockedOrders.mockResolvedValue([
      { id: 1, article: "TS-0128", skus: ["2030334278675"], warehouseId: 696858 },
    ]);
    const snap = await runMarkingOnce();
    expect(snap.ordersTarget).toBe(0);
    expect(mockedCreate).not.toHaveBeenCalled();
    expect(snap.success).toBe(true);
  });

  it("собирает TS-заказы в поставку и крепит sgtin", async () => {
    mockedOrders.mockResolvedValue([
      {
        id: 10,
        article: "TS-0195",
        skus: ["2052453758821"],
        warehouseId: 696858,
        requiredMeta: ["sgtin"],
      },
      {
        id: 11,
        article: "TS-0250",
        skus: ["2091486405814"],
        warehouseId: 696858,
      },
      { id: 12, article: "TS-0001", skus: ["1"], warehouseId: 696858 },
    ]);

    const pool = new MarkingCodePool(parseMarkingCodes(SAMPLE), ctx.statePath);
    const snap = await runMarkingOnce(pool);

    expect(snap.ordersTarget).toBe(2);
    expect(mockedCreate).toHaveBeenCalledTimes(1);
    expect(mockedAdd).toHaveBeenCalledWith("WB-GI-TEST", [10, 11]);
    expect(mockedSgtin).toHaveBeenCalledTimes(2);
    expect(snap.attached).toBe(2);
    expect(snap.supplies).toContain("WB-GI-TEST");
    expect(snap.results.every((r) => r.sgtinAttached)).toBe(true);
  });
});
