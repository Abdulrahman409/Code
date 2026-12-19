import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { headerKey, suggestColumns, type ColumnMapping } from "@/lib/import/fields";
import { numberText } from "@/lib/import/normalize";
import { buildPlan, splitCoordinates } from "@/lib/import/plan";
import { ImportFileError, detectHeaderRow, headersOf, readSpreadsheet } from "@/lib/import/read";

/**
 * The invented owner spreadsheet (tests/fixtures/import/invented-owner-file.md):
 * laid out the way owners keep their files, not the way the import was built.
 * Phase 3 is closed on this file; a real owner file is checked in the pilot.
 */

const INVENTED = path.resolve(__dirname, "../fixtures/import/invented-owner-file-ar.xlsx");

async function planInvented(values = {}) {
  const file = await readSpreadsheet(new Uint8Array(await readFile(INVENTED)));
  const headerRow = detectHeaderRow(file.rows);
  const columns = suggestColumns(headersOf(file.rows, headerRow));
  const plan = buildPlan(file.rows, {
    headerRow,
    columns,
    values,
    existingCodes: new Set(),
    defaultCity: "riyadh",
    owners: [],
  });
  return { file, headerRow, columns, plan };
}

describe("invented owner spreadsheet", () => {
  it("skips the summary sheet and reads the register sheet", async () => {
    const { file, headerRow } = await planInvented();
    expect(file.sheetNames).toEqual(["ملخص", "الأملاك"]);
    expect(file.sheetName).toBe("الأملاك");
    expect(headerRow + 1).toBe(4);
  });

  it("maps every register column and leaves tenant names and phones out", async () => {
    const { file, headerRow, columns } = await planInvented();
    const byHeader = Object.fromEntries(
      headersOf(file.rows, headerRow).map((h, i) => [h, columns[i] ?? null]),
    );
    expect(byHeader).toMatchObject({
      "اسم المالك": "ownerName",
      "كود الأصل": "code",
      النوع: "type",
      "رقم الصك": "deedNumber",
      الحي: "district",
      "المساحة م2": "areaSqm",
      "قيمة الأصل (ريال)": "value",
      الاحداثيات: "coordinates",
      الحالة: "technicalCondition",
      "رقم الوحدة": "unitCode",
      "نوع الوحدة": "unitType",
      "مساحة الوحدة م2": "unitAreaSqm",
      "الحالة الإيجارية": "occupancy",
      "شاغرة منذ": "vacancyStartDate",
      "اسم المستأجر": null,
      "جوال المستأجر": null,
      ملاحظات: null,
      م: null,
    });
  });

  it("gives every row the expected result", async () => {
    const { plan } = await planInvented();
    const status = Object.fromEntries(plan.rows.map((r) => [r.row, r.status]));
    expect(status).toEqual({
      5: "accepted",
      6: "accepted",
      7: "rejected",
      8: "accepted",
      9: "accepted",
      10: "rejected",
      12: "accepted",
      13: "accepted",
      14: "accepted",
      15: "accepted",
      17: "accepted",
      18: "rejected",
      19: "accepted",
      20: "duplicate",
    });
    expect(plan.counts).toEqual({
      rows: 14,
      accepted: 10,
      rejected: 3,
      duplicate: 1,
      assets: 6,
      units: 7,
    });
  });

  it("gives the reason for each rejected row", async () => {
    const { plan } = await planInvented();
    const issue = (row: number) => plan.rows.find((r) => r.row === row)!.issues[0];
    expect(issue(7)).toMatchObject({ field: "value", message: "err.money" });
    expect(issue(10)).toMatchObject({ field: "occupancy", message: "unknownWord", value: "فاضي" });
    expect(issue(18)).toMatchObject({ field: "vacancyStartDate", message: "err.date" });
  });

  it("accepts the colloquial word once the user translates it", async () => {
    const { plan } = await planInvented({ occupancy: { فاضي: "VACANT" } });
    const row = plan.rows.find((r) => r.row === 10)!;
    expect(row.status).toBe("accepted");
    expect(row.converted).toEqual([
      { field: "vacancyStartDate", hijri: "1446/09/01", gregorian: "2025-03-01" },
    ]);
    const warehouse = plan.assets.find((a) => a.asset.code === "NK-WHS-01")!;
    expect(warehouse.units.map((u) => [u.code, u.occupancy, u.vacancyStartDate])).toEqual([
      ["1", "OCCUPIED", null],
      ["2", "OCCUPIED", null],
      ["3", "VACANT", "2025-03-01"],
    ]);
  });

  it("cleans the values owners write", async () => {
    const { plan } = await planInvented();
    const byCode = Object.fromEntries(plan.assets.map((a) => [a.asset.code, a]));

    // Arabic digits, separators and coordinates in one cell.
    expect(byCode["NK-LND-01"].asset).toMatchObject({
      type: "LAND",
      areaSqm: "15000",
      estimatedValue: "22500000",
      latitude: "24.8012",
      longitude: "46.6158",
    });
    // Lower-case code with a trailing space, and the area written with its unit.
    expect(byCode["nk-lnd-02"].asset).toMatchObject({ areaSqm: "8000" });
    // The warehouse keeps its value.
    expect(byCode["NK-WHS-01"].asset).toMatchObject({
      type: "WAREHOUSE",
      marketValue: "12000000",
    });
    // Merged asset cells: the building's units follow the first row.
    const building = byCode["NK-BLD-01"];
    expect(building.asset).toMatchObject({ type: "BUILDING", marketValue: "30000000" });
    expect(building.units.map((u) => [u.code, u.occupancy, u.vacancyStartDate])).toEqual([
      ["101", "OCCUPIED", null],
      ["102", "VACANT", "2026-03-01"],
      ["103", "OCCUPIED", null],
      ["104", "VACANT", "2025-03-01"],
    ]);
  });

  it("reads a rest house as its own type (decided 16 December 2026)", async () => {
    const { plan } = await planInvented();
    const restHouse = plan.assets.find((a) => a.asset.code === "WH-FRM-01")!;
    expect(restHouse.asset).toMatchObject({ type: "REST_HOUSE", marketValue: "3500000" });
  });

  it("matches the second owner's name despite extra spaces", async () => {
    const { plan } = await planInvented();
    expect(plan.newOwners).toEqual(["مؤسسة النخيل التجريبية", "شركة الواحة للاختبار"]);
  });

  it("never carries tenant names or phone numbers into the plan", async () => {
    const { plan } = await planInvented();
    const text = JSON.stringify(plan);
    expect(text).not.toContain("مستأجر تجريبي");
    expect(text).not.toContain("0500000");
  });
});

describe("choosing the sheet", () => {
  async function workbook(sheets: Record<string, unknown[][]>) {
    const wb = new ExcelJS.Workbook();
    for (const [name, rows] of Object.entries(sheets)) {
      const ws = wb.addWorksheet(name);
      for (const r of rows) ws.addRow(r);
    }
    return new Uint8Array(await wb.xlsx.writeBuffer());
  }

  it("reads the named sheet when the user picks one", async () => {
    const bytes = new Uint8Array(await readFile(INVENTED));
    const file = await readSpreadsheet(bytes, "ملخص");
    expect(file.sheetName).toBe("ملخص");
    expect(file.sheetNames).toEqual(["ملخص", "الأملاك"]);
  });

  it("falls back to the best sheet when the named one is gone", async () => {
    const bytes = new Uint8Array(await readFile(INVENTED));
    expect((await readSpreadsheet(bytes, "ورقة محذوفة")).sheetName).toBe("الأملاك");
  });

  it("takes the first sheet when no sheet has known column names", async () => {
    const bytes = await workbook({ أولى: [["أ", "ب", "ج"]], ثانية: [["د", "هـ", "و"]] });
    expect((await readSpreadsheet(bytes)).sheetName).toBe("أولى");
  });

  it("refuses an empty sheet", async () => {
    const bytes = await workbook({
      السجل: [
        ["كود الأصل", "النوع", "اسم المالك"],
        ["X-1", "أرض", "مالك"],
      ],
      فارغة: [],
    });
    await expect(readSpreadsheet(bytes, "فارغة")).rejects.toBeInstanceOf(ImportFileError);
  });

  it("reports no sheets for a CSV file", async () => {
    const file = await readSpreadsheet(new TextEncoder().encode("كود الأصل,النوع\nX-1,أرض\n"));
    expect(file.sheetName).toBeNull();
    expect(file.sheetNames).toEqual([]);
  });
});

describe("header and value helpers", () => {
  it("matches headers with or without the unit", () => {
    expect(headerKey("المساحة م2")).toBe(headerKey("المساحة"));
    expect(headerKey("قيمة الأصل (ريال)")).toBe(headerKey("قيمة الأصل"));
    expect(headerKey("مساحة الوحدة (م²)")).toBe(headerKey("مساحة الوحدة"));
  });

  it("removes only the unit the column expects", () => {
    expect(numberText("8000 م²", "sqm")).toBe("8000");
    expect(numberText("١٢٬٥٠٠ متر مربع", "sqm")).toBe("12500");
    expect(numberText("750,000 ريال", "sar")).toBe("750000");
    expect(numberText("750,000 ر.س", "sar")).toBe("750000");
    // A unit that does not belong to the column stays, and the check refuses it.
    expect(numberText("8000 ريال", "sqm")).toBe("8000ريال");
    expect(numberText("8000 م²")).toBe("8000م²");
  });

  it("splits a coordinates cell", () => {
    expect(splitCoordinates("24.8012, 46.6158")).toEqual({
      latitude: "24.8012",
      longitude: "46.6158",
    });
    expect(splitCoordinates("24.8012،46.6158")).toEqual({
      latitude: "24.8012",
      longitude: "46.6158",
    });
    expect(splitCoordinates("24.8012 46.6158")).toEqual({
      latitude: "24.8012",
      longitude: "46.6158",
    });
    expect(splitCoordinates("حي الملقا")).toBeNull();
  });

  it("rejects a coordinates cell that is not two numbers", () => {
    const columns: ColumnMapping = { 0: "ownerName", 1: "code", 2: "type", 3: "coordinates" };
    const plan = buildPlan(
      [
        ["اسم المالك", "كود الأصل", "النوع", "الإحداثيات"],
        ["مالك تجريبي", "T-LND-1", "أرض", "شمال الرياض"],
      ],
      { headerRow: 0, columns, existingCodes: new Set(), defaultCity: "riyadh", owners: [] },
    );
    expect(plan.rows[0]).toMatchObject({
      status: "rejected",
      issues: [{ field: "coordinates", message: "coordinatesCell" }],
    });
  });

  it("imports the price per square metre for land", () => {
    const grid = [
      ["اسم المالك", "كود الأصل", "النوع", "المساحة", "سعر المتر (ريال)"],
      ["مالك تجريبي", "T-LND-2", "أرض", "1000", "2,500 ريال"],
    ];
    const columns = suggestColumns(headersOf(grid, 0));
    expect(Object.values(columns)).toContain("pricePerSqm");
    const plan = buildPlan(grid, {
      headerRow: 0,
      columns,
      existingCodes: new Set(),
      defaultCity: "riyadh",
      owners: [],
    });
    expect(plan.rows[0].status).toBe("accepted");
    expect(plan.assets[0].asset).toMatchObject({ pricePerSqm: "2500" });
  });
});
