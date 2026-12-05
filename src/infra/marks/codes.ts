import fs from "node:fs";

export interface MarkingCode {
  raw: string;
  /** GTIN-14 из AI 01. */
  gtin: string | null;
  /** Баркод без ведущего нуля GTIN (EAN-13 и т.п.). */
  barcodeHint: string | null;
}

/** Извлечь GTIN-14 из Data Matrix (AI 01). */
export function extractGtin(code: string): string | null {
  const m = code.match(/^01(\d{14})/);
  return m ? m[1] : null;
}

export function gtinToBarcodeHint(gtin: string): string {
  return gtin.replace(/^0+/, "") || gtin;
}

export function parseMarkingCodeLine(line: string): MarkingCode | null {
  const raw = line.replace(/\r$/, "");
  if (!raw.trim()) return null;
  const gtin = extractGtin(raw);
  return {
    raw,
    gtin,
    barcodeHint: gtin ? gtinToBarcodeHint(gtin) : null,
  };
}

export function parseMarkingCodes(content: string): MarkingCode[] {
  const out: MarkingCode[] = [];
  const seen = new Set<string>();
  for (const line of content.split(/\r?\n/)) {
    const parsed = parseMarkingCodeLine(line);
    if (!parsed) continue;
    if (seen.has(parsed.raw)) continue;
    seen.add(parsed.raw);
    out.push(parsed);
  }
  return out;
}

export function readMarkingCodes(filePath: string): MarkingCode[] {
  if (!fs.existsSync(filePath)) {
    return [];
  }
  const content = fs.readFileSync(filePath, "utf8");
  return parseMarkingCodes(content);
}

export interface MarkingPoolState {
  usedCodes: string[];
  /** orderId → code */
  attached: Record<string, string>;
  /** warehouseId → supplyId */
  supplies: Record<string, string>;
}

export function loadPoolState(filePath: string): MarkingPoolState {
  if (!fs.existsSync(filePath)) {
    return { usedCodes: [], attached: {}, supplies: {} };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as Partial<MarkingPoolState>;
    return {
      usedCodes: Array.isArray(raw.usedCodes) ? raw.usedCodes.map(String) : [],
      attached:
        raw.attached && typeof raw.attached === "object"
          ? Object.fromEntries(
              Object.entries(raw.attached).map(([k, v]) => [String(k), String(v)]),
            )
          : {},
      supplies:
        raw.supplies && typeof raw.supplies === "object"
          ? Object.fromEntries(
              Object.entries(raw.supplies).map(([k, v]) => [String(k), String(v)]),
            )
          : {},
    };
  } catch {
    return { usedCodes: [], attached: {}, supplies: {} };
  }
}

export function savePoolState(filePath: string, state: MarkingPoolState): void {
  const dir = filePath.includes("/") ? filePath.slice(0, filePath.lastIndexOf("/")) : ".";
  if (dir && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2), "utf8");
}

/**
 * Выбрать код для заказа по совпадению GTIN/баркода со skus.
 * Чужой GTIN (например код от другого артикула) не подставляем.
 */
export function pickCodeForSkus(
  available: MarkingCode[],
  skus: string[],
): MarkingCode | undefined {
  const skuSet = new Set(skus.map(String));
  return available.find((c) => {
    if (c.barcodeHint && skuSet.has(c.barcodeHint)) return true;
    if (c.gtin && skuSet.has(c.gtin)) return true;
    if (c.gtin && skuSet.has(c.gtin.replace(/^0/, ""))) return true;
    return false;
  });
}

export class MarkingCodePool {
  private readonly all: MarkingCode[];
  private used: Set<string>;
  private attached: Map<number, string>;
  private supplies: Map<number, string>;
  private readonly statePath: string;

  constructor(codes: MarkingCode[], statePath: string, state?: MarkingPoolState) {
    this.all = codes;
    this.statePath = statePath;
    const loaded = state ?? loadPoolState(statePath);
    this.used = new Set(loaded.usedCodes);
    this.attached = new Map(
      Object.entries(loaded.attached).map(([k, v]) => [Number(k), v] as const),
    );
    this.supplies = new Map(
      Object.entries(loaded.supplies).map(([k, v]) => [Number(k), v] as const),
    );
  }

  static fromFile(codesPath: string, statePath: string): MarkingCodePool {
    return new MarkingCodePool(readMarkingCodes(codesPath), statePath);
  }

  get codesLeft(): number {
    return this.all.filter((c) => !this.used.has(c.raw)).length;
  }

  getAvailable(): MarkingCode[] {
    return this.all.filter((c) => !this.used.has(c.raw));
  }

  getAttachedCode(orderId: number): string | undefined {
    return this.attached.get(orderId);
  }

  getSupplyId(warehouseId: number): string | undefined {
    return this.supplies.get(warehouseId);
  }

  setSupplyId(warehouseId: number, supplyId: string): void {
    this.supplies.set(warehouseId, supplyId);
    this.persist();
  }

  allocate(orderId: number, skus: string[]): MarkingCode | undefined {
    const existing = this.attached.get(orderId);
    if (existing) {
      const found = this.all.find((c) => c.raw === existing);
      return found ?? { raw: existing, gtin: extractGtin(existing), barcodeHint: null };
    }
    const picked = pickCodeForSkus(this.getAvailable(), skus);
    if (!picked) return undefined;
    this.used.add(picked.raw);
    this.attached.set(orderId, picked.raw);
    this.persist();
    return picked;
  }

  /** Откатить назначение, если PUT sgtin не прошёл. */
  release(orderId: number): void {
    const code = this.attached.get(orderId);
    if (!code) return;
    this.attached.delete(orderId);
    this.used.delete(code);
    this.persist();
  }

  private persist(): void {
    savePoolState(this.statePath, {
      usedCodes: [...this.used],
      attached: Object.fromEntries(
        [...this.attached.entries()].map(([k, v]) => [String(k), v]),
      ),
      supplies: Object.fromEntries(
        [...this.supplies.entries()].map(([k, v]) => [String(k), v]),
      ),
    });
  }
}
