import fs from "node:fs";
import path from "node:path";
import { config } from "../config/index.js";

function ensureLogsDir(): void {
  fs.mkdirSync(config.logsDir, { recursive: true });
}

function logFilePath(): string {
  const day = new Date().toISOString().slice(0, 10);
  return path.join(config.logsDir, `http-${day}.log`);
}

function maskHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === "authorization") {
      out[key] = "***";
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function info(message: string, extra?: unknown): void {
  const line = extra === undefined ? message : `${message} ${safeJson(extra)}`;
  console.log(`[INFO] ${new Date().toISOString()} ${line}`);
}

export function error(message: string, extra?: unknown): void {
  const line = extra === undefined ? message : `${message} ${safeJson(extra)}`;
  console.error(`[ERROR] ${new Date().toISOString()} ${line}`);
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

export interface HttpLogEntry {
  method: string;
  url: string;
  requestHeaders: Record<string, string>;
  requestBody?: unknown;
  status?: number;
  responseHeaders?: Record<string, string>;
  responseBody?: unknown;
  error?: string;
  durationMs: number;
}

export interface HttpLogView {
  ts: string;
  method: string;
  url: string;
  shortUrl: string;
  status?: number;
  error?: string;
  durationMs: number;
  ok: boolean;
}

const RECENT_LIMIT = 80;
const recentHttp: HttpLogView[] = [];

function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.pathname}${u.search}`;
  } catch {
    return url;
  }
}

export function logHttp(entry: HttpLogEntry): void {
  ensureLogsDir();
  const ts = new Date().toISOString();
  const record = {
    ts,
    ...entry,
    requestHeaders: maskHeaders(entry.requestHeaders),
  };
  fs.appendFileSync(logFilePath(), JSON.stringify(record) + "\n", "utf8");
  console.log(
    `[HTTP] ${entry.method} ${entry.url} -> ${entry.status ?? "ERR"} (${entry.durationMs}ms)`,
  );

  recentHttp.unshift({
    ts,
    method: entry.method,
    url: entry.url,
    shortUrl: shortUrl(entry.url),
    status: entry.status,
    error: entry.error,
    durationMs: entry.durationMs,
    ok: entry.status !== undefined && entry.status >= 200 && entry.status < 300,
  });
  if (recentHttp.length > RECENT_LIMIT) {
    recentHttp.length = RECENT_LIMIT;
  }
}

export function getRecentHttp(limit = 40): HttpLogView[] {
  return recentHttp.slice(0, limit);
}

export function httpStats(limit = 40): { total: number; ok: number; fail: number; rateLimited: number } {
  const slice = recentHttp.slice(0, limit);
  return {
    total: slice.length,
    ok: slice.filter((e) => e.ok).length,
    fail: slice.filter((e) => !e.ok).length,
    rateLimited: slice.filter((e) => e.status === 429).length,
  };
}

export function currentLogPath(): string {
  return logFilePath();
}
