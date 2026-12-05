import type {
  CsvStep,
  FailedItem,
  FileMode,
  NormalizeStep,
  RunSnapshot,
  SendStep,
  StockListItem,
} from "../domain/types.js";

export type { FailedItem, FileMode, RunSnapshot, StockListItem };

function emptyCsvStep(): CsvStep {
  return {
    status: "pending",
    at: null,
    path: null,
    mode: null,
    rawLines: 0,
    uniqueBarcodes: 0,
    error: null,
  };
}

function emptyNormalizeStep(): NormalizeStep {
  return {
    status: "pending",
    at: null,
    validRows: 0,
    brokenRows: 0,
    unmapped: 0,
    readyToSend: 0,
    stockSum: 0,
    brokenSamples: [],
  };
}

function emptySendStep(): SendStep {
  return {
    status: "pending",
    at: null,
    warehouseId: null,
    updated: 0,
    retries: 0,
    error: null,
  };
}

const initial: RunSnapshot = {
  startedAt: null,
  finishedAt: null,
  success: null,
  mode: null,
  csvRows: 0,
  toSend: 0,
  stockSum: 0,
  updatedCount: 0,
  failed: [],
  invalidRows: 0,
  unmappedBarcodes: [],
  retries: 0,
  warehouseId: null,
  phase: "idle",
  message: "Сервис ещё не выполнял проход",
  durationMs: null,
  logPath: null,
  csvStep: emptyCsvStep(),
  normalizeStep: emptyNormalizeStep(),
  sendStep: emptySendStep(),
  stockItems: [],
  nextRunAt: null,
};

let current: RunSnapshot = structuredClone(initial);
let lastKnownBarcodes: string[] = [];
let running = false;
const HISTORY_LIMIT = 12;
const history: RunSnapshot[] = [];

function cloneSnapshot(s: RunSnapshot): RunSnapshot {
  return structuredClone(s);
}

export function getState(): RunSnapshot {
  return cloneSnapshot(current);
}

export function getHistory(): RunSnapshot[] {
  return history.map(cloneSnapshot);
}

export function isRunning(): boolean {
  return running;
}

export function beginRun(): void {
  const nextRunAt = current.nextRunAt;
  const prevItems = current.stockItems;
  current = {
    ...structuredClone(initial),
    startedAt: new Date().toISOString(),
    phase: "starting",
    message: "Проход выполняется…",
    nextRunAt,
    // не мигаем пустой вкладкой «Остатки» во время нового прохода
    stockItems: prevItems,
  };
  running = true;
}

export function patchRun(patch: Partial<RunSnapshot>): void {
  current = {
    ...current,
    ...patch,
    failed: patch.failed ? [...patch.failed] : current.failed,
    unmappedBarcodes: patch.unmappedBarcodes
      ? [...patch.unmappedBarcodes]
      : current.unmappedBarcodes,
    stockItems: patch.stockItems ? [...patch.stockItems] : current.stockItems,
    csvStep: patch.csvStep ? { ...current.csvStep, ...patch.csvStep } : current.csvStep,
    normalizeStep: patch.normalizeStep
      ? {
          ...current.normalizeStep,
          ...patch.normalizeStep,
          brokenSamples: patch.normalizeStep.brokenSamples
            ? [...patch.normalizeStep.brokenSamples]
            : current.normalizeStep.brokenSamples,
        }
      : current.normalizeStep,
    sendStep: patch.sendStep ? { ...current.sendStep, ...patch.sendStep } : current.sendStep,
  };
}

export function finishRun(patch: Partial<RunSnapshot>): void {
  patchRun(patch);
  current.finishedAt = new Date().toISOString();
  running = false;
  history.unshift(cloneSnapshot(current));
  if (history.length > HISTORY_LIMIT) {
    history.length = HISTORY_LIMIT;
  }
}

export function setNextRunAt(iso: string | null): void {
  current.nextRunAt = iso;
}

export function setLastKnownBarcodes(barcodes: string[]): void {
  if (barcodes.length > 0) {
    lastKnownBarcodes = [...barcodes];
  }
}

export function getLastKnownBarcodes(): string[] {
  return [...lastKnownBarcodes];
}
