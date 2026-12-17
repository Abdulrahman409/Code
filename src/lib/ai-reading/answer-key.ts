/**
 * Compares AI readings with a known answer key (the invented documents in
 * tests/fixtures/intake). Used by scripts/ai-reading-check.ts to measure
 * reading accuracy without marking every value by hand. The reviewer's own
 * marks (marks.ts) stay the record in the app.
 */
import { FIELDS_BY_KIND, type FieldReadings, type ReadKind } from "./types";

export type KeyDocument = {
  id: string;
  file: string;
  kind: ReadKind;
  expect: Record<string, string | null>;
  alsoCorrect?: Record<string, string[]>;
};

export type FieldResult = {
  field: string;
  expected: string | null;
  read: string | null;
  confidence: number;
  correct: boolean;
};

const NUMBER_FIELDS = new Set(["areaSqm", "annualRent"]);

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
function plain(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/\u0640/g, "") // tatweel
    .replace(/\s+/g, " ")
    .trim();
}

function asNumber(value: string): number | null {
  const n = Number(plain(value).replace(/[,٬]/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** True when a read value matches the expected one or an accepted alternative. */
export function sameValue(
  field: string,
  read: string | null,
  expected: string | null,
  also: string[] = [],
): boolean {
  if (expected === null) return read === null || plain(read) === "";
  if (read === null) return false;
  for (const want of [expected, ...also]) {
    if (NUMBER_FIELDS.has(field)) {
      const a = asNumber(read);
      const b = asNumber(want);
      if (a !== null && b !== null && Math.abs(a - b) < 0.005) return true;
    } else if (plain(read) === plain(want)) {
      return true;
    }
  }
  return false;
}

/** Every field the reader asks for, checked against the key. */
export function checkReading(doc: KeyDocument, fields: FieldReadings): FieldResult[] {
  return FIELDS_BY_KIND[doc.kind].map((field) => {
    const reading = fields[field];
    const expected = doc.expect[field] ?? null;
    const read = reading?.value ?? null;
    return {
      field,
      expected,
      read,
      confidence: reading?.confidence ?? 0,
      correct: sameValue(field, read, expected, doc.alsoCorrect?.[field]),
    };
  });
}

export type Tally = { correct: number; total: number };
export const share = (t: Tally) => (t.total === 0 ? 0 : t.correct / t.total);

/** Totals by kind, by field, and above or below the threshold. */
export function summarize(results: { kind: ReadKind; fields: FieldResult[] }[], threshold: number) {
  const add = (map: Map<string, Tally>, key: string, ok: boolean) => {
    const t = map.get(key) ?? { correct: 0, total: 0 };
    t.total += 1;
    if (ok) t.correct += 1;
    map.set(key, t);
  };
  const all: Tally = { correct: 0, total: 0 };
  const byKind = new Map<string, Tally>();
  const byField = new Map<string, Tally>();
  const byConfidence = new Map<string, Tally>();
  for (const r of results) {
    for (const f of r.fields) {
      all.total += 1;
      if (f.correct) all.correct += 1;
      add(byKind, r.kind, f.correct);
      add(byField, `${r.kind}.${f.field}`, f.correct);
      add(byConfidence, f.confidence >= threshold ? "above" : "below", f.correct);
    }
  }
  return { all, byKind, byField, byConfidence };
}
