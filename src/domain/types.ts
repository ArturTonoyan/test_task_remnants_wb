export interface StockRow {
  barcode: string;
  amount: number;
}

export interface InvalidRow {
  line: number;
  raw: string;
  reason: string;
}

export interface CsvParseResult {
  rows: StockRow[];
  invalidRows: InvalidRow[];
}

export interface StockUpdateItem {
  chrtId?: number;
  sku?: string;
  amount: number;
}

export interface MapResult {
  items: StockUpdateItem[];
  unmappedBarcodes: string[];
}

export type FileMode = "normal" | "stale" | "missing";

export type StepStatus = "pending" | "running" | "ok" | "error" | "skip";

export interface FailedItem {
  barcode?: string;
  chrtId?: number;
  reason: string;
}

export interface CsvStep {
  status: StepStatus;
  at: string | null;
  path: string | null;
  mode: FileMode | null;
  /** Сырых строк данных (без пустых, после заголовка). */
  rawLines: number;
  /** Уникальных баркодов после разбора. */
  uniqueBarcodes: number;
  error: string | null;
}

export interface NormalizeStep {
  status: StepStatus;
  at: string | null;
  /** Валидных к маппингу. */
  validRows: number;
  /** Битых строк CSV (н/д, отрицательные…). */
  brokenRows: number;
  /** Баркодов без chrtId. */
  unmapped: number;
  /** Готово к отправке в WB. */
  readyToSend: number;
  /** Сумма остатков в payload. */
  stockSum: number;
  brokenSamples: InvalidRow[];
}

export interface SendStep {
  status: StepStatus;
  at: string | null;
  warehouseId: number | null;
  updated: number;
  retries: number;
  error: string | null;
}

export type StockItemStatus =
  | "ready"
  | "sent"
  | "broken"
  | "unmapped"
  | "rounded"
  | "failed";

export interface StockListItem {
  barcode: string;
  amount: number;
  status: StockItemStatus;
  reason?: string;
  chrtId?: number;
}

export interface RunSnapshot {
  startedAt: string | null;
  finishedAt: string | null;
  success: boolean | null;
  mode: FileMode | null;
  csvRows: number;
  toSend: number;
  stockSum: number;
  updatedCount: number;
  failed: FailedItem[];
  invalidRows: number;
  unmappedBarcodes: string[];
  retries: number;
  warehouseId: number | null;
  phase: string;
  message: string;
  durationMs: number | null;
  logPath: string | null;
  csvStep: CsvStep;
  normalizeStep: NormalizeStep;
  sendStep: SendStep;
  stockItems: StockListItem[];
  /** Когда стартует следующий проход (ISO), null если идёт сейчас / once. */
  nextRunAt: string | null;
}

export interface Warehouse {
  id: number;
  name: string;
  officeId?: number;
  deliveryType?: number;
  cargoType?: number;
  isDeleting?: boolean;
  isProcessing?: boolean;
}
