import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkReading,
  sameValue,
  share,
  summarize,
  type KeyDocument,
} from "@/lib/ai-reading/answer-key";
import type { FieldReadings } from "@/lib/ai-reading/types";

const key = JSON.parse(
  readFileSync(path.join(__dirname, "../fixtures/intake/invented-documents.json"), "utf8"),
) as { documents: KeyDocument[] };
const doc = (id: string) => key.documents.find((d) => d.id === id)!;

/** A reading that gives exactly the expected values. */
function perfect(d: KeyDocument): FieldReadings {
  return Object.fromEntries(
    Object.entries(d.expect).map(([k, v]) => [k, { value: v, confidence: 0.95 }]),
  );
}

describe("comparing readings with the answer key", () => {
  it("the key covers every document and every field the reader asks for", () => {
    expect(key.documents).toHaveLength(20);
    for (const d of key.documents) {
      const results = checkReading(d, perfect(d));
      expect(
        results.every((r) => r.correct),
        d.id,
      ).toBe(true);
    }
  });

  it("numbers match whatever digits and separators they are written in", () => {
    expect(sameValue("areaSqm", "12,450.75", "12450.75")).toBe(true);
    expect(sameValue("areaSqm", "٣٬٢٠٠", "3200")).toBe(true);
    expect(sameValue("annualRent", "96000.00", "96000")).toBe(true);
    expect(sameValue("areaSqm", "3600", "60")).toBe(false);
  });

  it("text ignores spacing and tatweel but not a different word", () => {
    expect(sameValue("district", "  الياسمين ", "الياسمين")).toBe(true);
    expect(sameValue("district", "الياســمين", "الياسمين")).toBe(true);
    expect(sameValue("district", "النرجس", "الياسمين")).toBe(false);
  });

  it("accepted alternatives count as correct", () => {
    const d = doc("D07");
    const read = { ...perfect(d), district: { value: "حي القيروان", confidence: 0.9 } };
    expect(checkReading(d, read).find((r) => r.field === "district")!.correct).toBe(true);
  });

  it("an expected blank is correct only when nothing was read", () => {
    const d = doc("L06");
    expect(d.expect.ejarContractNumber).toBeNull();
    const invented = { ...perfect(d), ejarContractNumber: { value: "123", confidence: 0.4 } };
    expect(checkReading(d, invented).find((r) => r.field === "ejarContractNumber")!.correct).toBe(
      false,
    );
  });

  it("a wrong Hijri conversion and a missing field are wrong", () => {
    const d = doc("L03");
    const read: FieldReadings = {
      ...perfect(d),
      startDate: { value: "2026-06-17", confidence: 0.5 },
    };
    delete read.endDate;
    const results = checkReading(d, read);
    expect(results.filter((r) => !r.correct).map((r) => r.field)).toEqual(["startDate", "endDate"]);
  });

  it("totals split by kind, field and the threshold", () => {
    const deed = doc("D01");
    const lease = doc("L01");
    const deedRead = { ...perfect(deed), areaSqm: { value: "15", confidence: 0.6 } };
    const s = summarize(
      [
        { kind: "DEED", fields: checkReading(deed, deedRead) },
        { kind: "LEASE", fields: checkReading(lease, perfect(lease)) },
      ],
      0.8,
    );
    expect(s.all).toEqual({ correct: 8, total: 9 });
    expect(s.byKind.get("DEED")).toEqual({ correct: 2, total: 3 });
    expect(s.byField.get("DEED.areaSqm")).toEqual({ correct: 0, total: 1 });
    expect(s.byConfidence.get("below")).toEqual({ correct: 0, total: 1 });
    expect(share(s.all)).toBeCloseTo(8 / 9);
  });
});
