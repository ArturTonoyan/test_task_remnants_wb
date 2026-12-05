import type {
  CsvStep,
  FailedItem,
  FileMode,
  MarkingSnapshot,
  NormalizeStep,
  RunSnapshot,
  SendStep,
  StockListItem,
  StockRow,
  WarehouseSendResult,
} from "../domain/types.js";

export type { FailedItem, FileMode, RunSnapshot, StockListItem, MarkingSnapshot };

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
  warehouseIds: [],
  warehouseResults: [],
  phase: "idle",
  message: "Сервис ещё не выполнял проход",
  durationMs: null,
  logPath: null,
  csvStep: emptyCsvStep(),
  normalizeStep: emptyNormalizeStep(),
  sendStep: emptySendStep(),
  stockItems: [],
  marking: null,
  nextRunAt: null,
};

let current: RunSnapshot = structuredClone(initial);
/** barcode+warehouse из последнего успешного CSV. */
let lastKnownRows: StockRow[] = [];
let running = false;
let lastMarking: MarkingSnapshot | null = null;
const HISTORY_LIMIT = 12;
const history: RunSnapshot[] = [];

function cloneSnapshot(s: RunSnapshot): RunSnapshot {
  return structuredClone(s);
}

export function getState(): RunSnapshot {
  const snap = cloneSnapshot(current);
  if (!snap.marking && lastMarking) {
    snap.marking = structuredClone(lastMarking);
  }
  return snap;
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
    stockItems: prevItems,
    marking: lastMarking ? structuredClone(lastMarking) : null,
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
    warehouseIds: patch.warehouseIds ? [...patch.warehouseIds] : current.warehouseIds,
    warehouseResults: patch.warehouseResults
      ? [...patch.warehouseResults]
      : current.warehouseResults,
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
    marking: patch.marking !== undefined ? patch.marking : current.marking,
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

export function setLastKnownRows(rows: StockRow[]): void {
  if (rows.length > 0) {
    lastKnownRows = rows.map((r) => ({ ...r }));
  }
}

/** @deprecated используйте setLastKnownRows; оставлено для тестов/совместимости. */
export function setLastKnownBarcodes(barcodes: string[]): void {
  if (barcodes.length > 0) {
    lastKnownRows = barcodes.map((barcode) => ({ barcode, amount: 1, warehouse: "" }));
  }
}

export function getLastKnownRows(): StockRow[] {
  return lastKnownRows.map((r) => ({ ...r }));
}

export function getLastKnownBarcodes(): string[] {
  return [...new Set(lastKnownRows.map((r) => r.barcode))];
}

export function setMarkingSnapshot(snap: MarkingSnapshot): void {
  lastMarking = structuredClone(snap);
  current = { ...current, marking: structuredClone(snap) };
}

export function getMarkingSnapshot(): MarkingSnapshot | null {
  return lastMarking ? structuredClone(lastMarking) : null;
}

export function emptyMarkingSnapshot(): MarkingSnapshot {
  return {
    startedAt: null,
    finishedAt: null,
    success: null,
    message: "Маркировка ещё не выполнялась",
    ordersSeen: 0,
    ordersTarget: 0,
    attached: 0,
    supplies: [],
    codesLeft: 0,
    results: [],
    error: null,
  };
}

export type { WarehouseSendResult };
