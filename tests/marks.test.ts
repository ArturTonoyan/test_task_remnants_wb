import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  MarkingCodePool,
  extractGtin,
  parseMarkingCodes,
  pickCodeForSkus,
} from "../src/infra/marks/codes.js";

const SAMPLE = [
  "010205245375882121d65LHcOrQ1O2M\u001d93EGUH",
  "0102072508844545214D9qvA4WXngnM\u001d93cqCM",
  "010209148640581421GMPSDXPMtayIh\u001d93CnYj",
  "010202177364336021rK0sttgWYZ09v\u001d93SdC9",
].join("\n");

describe("marking codes", () => {
  it("парсит GTIN и GS-разделитель", () => {
    const codes = parseMarkingCodes(SAMPLE);
    expect(codes).toHaveLength(4);
    expect(extractGtin(codes[0].raw)).toBe("02052453758821");
    expect(codes[0].barcodeHint).toBe("2052453758821");
    expect(codes[0].raw).toContain("\u001d");
  });

  it("выбирает код по совпадению sku", () => {
    const codes = parseMarkingCodes(SAMPLE);
    const picked = pickCodeForSkus(codes, ["2091486405814"]);
    expect(picked?.barcodeHint).toBe("2091486405814");
  });

  it("не отдаёт чужой GTIN при отсутствии совпадения", () => {
    const codes = parseMarkingCodes(SAMPLE);
    expect(pickCodeForSkus(codes, ["9999999999999"])).toBeUndefined();
  });

  it("пул не переиспользует коды и пишет state", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "marks-"));
    const statePath = path.join(dir, "state.json");
    const pool = new MarkingCodePool(parseMarkingCodes(SAMPLE), statePath);
    expect(pool.codesLeft).toBe(4);

    const a = pool.allocate(101, ["2052453758821"]);
    expect(a?.barcodeHint).toBe("2052453758821");
    expect(pool.codesLeft).toBe(3);
    expect(pool.getAttachedCode(101)).toBe(a?.raw);

    const again = pool.allocate(101, ["2052453758821"]);
    expect(again?.raw).toBe(a?.raw);
    expect(pool.codesLeft).toBe(3);

    pool.release(101);
    expect(pool.codesLeft).toBe(4);
    expect(fs.existsSync(statePath)).toBe(true);
  });
});
