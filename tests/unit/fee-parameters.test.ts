import { describe, expect, it } from "vitest";
import { feeParameterSchema, inForce, standing, type FeeParameterRow } from "@/lib/fees/parameters";

/** Phase 7 step 1: the input rules per parameter and which value is in force on a day. */

const base = { effectiveFrom: "2026-01-01", note: "" };
const errorsOf = (input: Record<string, string>) => {
  const r = feeParameterSchema.safeParse({ ...base, ...input });
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path[0], i.message]));
};

describe("fee parameter input", () => {
  it("a white land rate needs a category and a percentage up to 100", () => {
    expect(errorsOf({ key: "WHITE_LAND_RATE", value: "7.5", priorityCategory: "2" })).toEqual({});
    expect(errorsOf({ key: "WHITE_LAND_RATE", value: "7.5", priorityCategory: "" })).toEqual({
      priorityCategory: "err.required",
    });
    expect(errorsOf({ key: "WHITE_LAND_RATE", value: "150", priorityCategory: "1" })).toEqual({
      value: "err.percent",
    });
    expect(errorsOf({ key: "WHITE_LAND_RATE", value: "2.555", priorityCategory: "1" })).toEqual({
      value: "err.percent",
    });
  });

  it("the threshold is an area above zero; vacancy is 1 to 12 months", () => {
    expect(errorsOf({ key: "WHITE_LAND_THRESHOLD_SQM", value: "5000" })).toEqual({});
    expect(errorsOf({ key: "WHITE_LAND_THRESHOLD_SQM", value: "0" })).toEqual({
      value: "err.area",
    });
    expect(errorsOf({ key: "LEGAL_VACANCY_MONTHS", value: "6" })).toEqual({});
    expect(errorsOf({ key: "LEGAL_VACANCY_MONTHS", value: "13" })).toEqual({
      value: "err.months",
    });
    expect(errorsOf({ key: "LEGAL_VACANCY_MONTHS", value: "1.5" })).toEqual({
      value: "err.months",
    });
  });

  it("a date must be a real calendar date", () => {
    expect(errorsOf({ key: "VACANT_FEE_RATE", value: "2", effectiveFrom: "2026-02-30" })).toEqual({
      effectiveFrom: "err.date",
    });
  });
});

describe("value in force", () => {
  const row = (
    id: string,
    effectiveFrom: string,
    value: string,
    priorityCategory: number | null = 1,
  ): FeeParameterRow => ({
    id,
    key: "WHITE_LAND_RATE",
    city: "riyadh",
    priorityCategory,
    value,
    isEstimate: false,
    effectiveFrom,
    note: null,
  });
  const rows = [
    row("old", "2026-01-01", "10"),
    row("new", "2026-07-01", "7.5"),
    row("next", "2027-01-01", "5"),
    row("other", "2026-01-01", "2.5", 4),
  ];

  it("takes the latest value dated on or before the day, per category", () => {
    const ids = (day: string) =>
      inForce(rows, day)
        .map((r) => r.id)
        .sort();
    expect(ids("2025-12-31")).toEqual([]);
    expect(ids("2026-06-30")).toEqual(["old", "other"]);
    expect(ids("2026-07-01")).toEqual(["new", "other"]);
    expect(ids("2027-03-01")).toEqual(["next", "other"]);
  });

  it("marks each stored value in force, upcoming or replaced", () => {
    const of = standing(rows, "2026-12-16");
    expect(rows.map((r) => [r.id, of(r)])).toEqual([
      ["old", "replaced"],
      ["new", "inForce"],
      ["next", "upcoming"],
      ["other", "inForce"],
    ]);
  });
});
