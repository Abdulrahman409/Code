import { describe, expect, it } from "vitest";
import { headersOf } from "@/lib/import/read";
import { suggestColumns } from "@/lib/import/fields";
import { buildPlan } from "@/lib/import/plan";

/**
 * Item 13 step 2: the city in a spreadsheet import. The column is optional;
 * a file without it takes the city chosen for the whole file, and an empty
 * cell in the column is an error to fix, never a silent Riyadh.
 */

const plan = (grid: string[][], defaultCity: string | null = null) =>
  buildPlan(grid, {
    headerRow: 0,
    columns: suggestColumns(headersOf(grid, 0)),
    existingCodes: new Set(),
    owners: [],
    defaultCity,
  });

describe("city column", () => {
  const grid = [
    ["اسم المالك", "كود الأصل", "النوع", "المدينة"],
    ["مالك تجريبي", "C-1", "أرض", "جدة"],
    ["مالك تجريبي", "C-2", "أرض", "Dammam"],
    ["مالك تجريبي", "C-3", "أرض", ""],
    ["مالك تجريبي", "C-4", "أرض", "أطلانتس"],
  ];

  it("is suggested from its Arabic header and reads Arabic and English names", () => {
    const p = plan(grid, "riyadh");
    expect(p.assets.map((a) => [a.asset.code, a.asset.city])).toEqual([
      ["C-1", "jeddah"],
      ["C-2", "dammam"],
    ]);
  });

  it("does not fill an empty cell from the file-wide city", () => {
    const p = plan(grid, "riyadh");
    expect(p.rows[2]).toMatchObject({
      status: "rejected",
      issues: [{ field: "city", message: "err.city" }],
    });
  });

  it("asks for an unknown name to be translated", () => {
    expect(plan(grid).rows[3]).toMatchObject({
      status: "rejected",
      issues: [{ field: "city", message: "unknownWord", value: "أطلانتس" }],
    });
  });
});

describe("file without a city column", () => {
  const grid = [
    ["اسم المالك", "كود الأصل", "النوع"],
    ["مالك تجريبي", "N-1", "أرض"],
  ];

  it("takes the city chosen for the whole file", () => {
    expect(plan(grid, "khobar").assets[0].asset.city).toBe("khobar");
  });

  it("rejects the row when no city was chosen", () => {
    expect(plan(grid).rows[0]).toMatchObject({
      status: "rejected",
      issues: [{ field: "city", message: "err.city" }],
    });
  });
});
