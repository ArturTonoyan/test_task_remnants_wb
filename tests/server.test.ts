import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "../src/web/server.js";
import { beginRun, finishRun } from "../src/services/state.js";

describe("web server", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createServer();
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("no port");
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("GET /health", async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it("GET /api/status отражает finishRun", async () => {
    beginRun();
    finishRun({
      success: true,
      mode: "normal",
      updatedCount: 3,
      message: "test-ok",
      warehouseId: 42,
      retries: 1,
    });

    const res = await fetch(`${baseUrl}/api/status`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      updatedCount: number;
      message: string;
      warehouseId: number;
    };
    expect(body.success).toBe(true);
    expect(body.updatedCount).toBe(3);
    expect(body.message).toBe("test-ok");
    expect(body.warehouseId).toBe(42);
  });

  it("GET / отдаёт HTML", async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/html/);
    const html = await res.text();
    expect(html).toContain("WB Stocks Sync");
  });
});
