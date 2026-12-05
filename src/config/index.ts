import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "../..");

function envString(name: string, fallback?: string): string {
  const value = process.env[name]?.trim();
  if (value) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing required env: ${name}`);
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    throw new Error(`Env ${name} must be a number, got: ${raw}`);
  }
  return n;
}

function envBool(name: string, fallback = false): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  return raw === "1" || raw === "true" || raw === "yes";
}

export const config = {
  token: envString("WB_TOKEN"),
  contentApi: envString("WB_CONTENT_API", "https://content-api.essentq.ru").replace(/\/$/, ""),
  marketplaceApi: envString("WB_MARKETPLACE_API", "https://marketplace-api.essentq.ru").replace(
    /\/$/,
    "",
  ),
  commonApi: envString("WB_COMMON_API", "https://common-api.essentq.ru").replace(/\/$/, ""),
  stocksCsvPath: path.resolve(ROOT_DIR, envString("STOCKS_CSV_PATH", "data/stocks.csv")),
  syncIntervalMs: envInt("SYNC_INTERVAL_MS", 60_000),
  concurrency: envInt("CONCURRENCY", 20),
  batchSize: Math.min(1000, Math.max(1, envInt("BATCH_SIZE", 1000))),
  requestIntervalMs: envInt("REQUEST_INTERVAL_MS", 250),
  warehouseId: process.env.WAREHOUSE_ID?.trim()
    ? Number(process.env.WAREHOUSE_ID)
    : undefined,
  staleFileHours: envInt("STALE_FILE_HOURS", 1),
  maxRetries: envInt("MAX_RETRIES", 10),
  port: envInt("PORT", 3000),
  once: envBool("ONCE", false),
  logsDir: path.resolve(ROOT_DIR, "logs"),
};
