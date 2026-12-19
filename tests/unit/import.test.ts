import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { choiceValue, suggestColumns } from "@/lib/import/fields";
import {
  cellText,
  dateValue,
  hijriToGregorian,
  numberText,
  westernDigits,
} from "@/lib/import/normalize";
import { buildPlan, isTotalsRow } from "@/lib/import/plan";
import {
  detectHeaderRow,
  detectKind,
  headersOf,
  parseCsv,
  readSpreadsheet,
} from "@/lib/import/read";

const SAMPLE = path.resolve(__dirname, "../fixtures/import/sample-register-ar.xlsx");

describe("value cleanup", () => {
  it("reads Arabic digits and thousands separators", () => {
    expect(westernDigits("١٢٠٠٠")).toBe("12000");
    expect(numberText("١٢٬٥٠٠٫٧٥")).toBe("12500.75");
    expect(numberText("4,750,000.50")).toBe("4750000.50");
    expect(numberText(85.5)).toBe("85.5");
  });

  it("leaves badly placed separators for the check to refuse", () => {
    expect(numberText("4,75")).toBe("4,75");
    expect(numberText("كبيرة")).toBe("كبيرة");
  });

  it("reads date cells, Excel serial numbers and typed dates", () => {
    expect(dateValue(new Date(Date.UTC(2026, 8, 1)))).toEqual({
      ok: true,
      value: "2026-09-01",
      hijri: null,
    });
    expect(dateValue(46266).value).toBe("2026-09-01");
    expect(dateValue("2026-07-15").value).toBe("2026-07-15");
    expect(dateValue("15/07/2026").value).toBe("2026-07-15");
    expect(dateValue("2026-02-30").ok).toBe(false);
    expect(dateValue("").value).toBe("");
  });

  it("converts Hijri dates with the Umm al-Qura calendar", () => {
    expect(hijriToGregorian(1447, 3, 12)).toBe("2025-09-04");
    expect(hijriToGregorian(1447, 1, 1)).toBe("2025-06-26");
    expect(dateValue("١٤٤٧/٠٣/١٢ هـ")).toEqual({
      ok: true,
      value: "2025-09-04",
      hijri: "1447/03/12",
    });
    expect(hijriToGregorian(1447, 13, 1)).toBeNull();
  });

  it("strips direction marks and extra spaces", () => {
    expect(cellText("‏  الملقا   ")).toBe("الملقا");
  });
});

describe("column and value words", () => {
  it("suggests fields from Arabic headers and ignores unknown columns", () => {
    const m = suggestColumns(["م", "المالك", "رمز الأصل", "المساحة (م²)", "ملاحظات"]);
    expect(m).toEqual({ 0: null, 1: "ownerName", 2: "code", 3: "areaSqm", 4: null });
  });

  it("maps a property name column, without taking the owner's name column", () => {
    const m = suggestColumns(["اسم المالك", "اسم العقار", "property name"]);
    expect(m).toEqual({ 0: "ownerName", 1: "name", 2: null });
  });

  it("lets a saved mapping win over the defaults", () => {
    const m = suggestColumns(["المساحة (م²)", "الرقم المرجعي"], {
      columns: { المساحة: null, "الرقم المرجعي": "code" },
      values: {},
    });
    expect(m).toEqual({ 0: null, 1: "code" });
  });

  it("translates owners' words into register values", () => {
    expect(choiceValue("occupancy", "مؤجرة")).toBe("OCCUPIED");
    expect(choiceValue("technicalCondition", "متوسطة")).toBe("FAIR");
    expect(choiceValue("type", "ارض")).toBe("LAND");
    expect(choiceValue("type", "فيلا")).toBeNull();
    expect(choiceValue("type", "فيلا", { type: { فيلا: "BUILDING" } })).toBe("BUILDING");
  });
});

describe("reading files", () => {
  it("tells xlsx from CSV by content", () => {
    expect(detectKind(new Uint8Array([0x50, 0x4b, 3, 4, 0]))).toBe("xlsx");
    expect(detectKind(new TextEncoder().encode("a,b\n1,2"))).toBe("csv");
    expect(detectKind(new Uint8Array([0xff, 0xd8, 0xff, 0]))).toBeNull();
  });

  it("parses quoted CSV fields and semicolons", () => {
    expect(parseCsv('﻿a,"b, c","d ""e"""\r\n1,,3')).toEqual([
      ["a", "b, c", 'd "e"'],
      ["1", null, "3"],
    ]);
    expect(parseCsv("a;b\n1;2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("sample owner spreadsheet (tests/fixtures/import/README.md)", () => {
  async function planSample(existingCodes: string[] = []) {
    const file = await readSpreadsheet(new Uint8Array(await readFile(SAMPLE)));
    const headerRow = detectHeaderRow(file.rows);
    const columns = suggestColumns(headersOf(file.rows, headerRow));
    const plan = buildPlan(file.rows, {
      headerRow,
      columns,
      existingCodes: new Set(existingCodes),
      defaultCity: "riyadh",
      owners: [],
    });
    return { file, headerRow, plan };
  }

  it("finds the header row under the title rows", async () => {
    const { headerRow, file } = await planSample();
    expect(file.sheetName).toBe("سجل الأصول");
    expect(headerRow + 1).toBe(4);
  });

  it("gives every row the expected result", async () => {
    const { plan } = await planSample();
    const status = Object.fromEntries(plan.rows.map((r) => [r.row, r.status]));
    expect(status).toEqual({
      5: "accepted",
      6: "accepted",
      7: "accepted",
      8: "accepted",
      9: "accepted",
      10: "accepted",
      11: "accepted",
      12: "accepted",
      13: "accepted",
      14: "rejected",
      15: "duplicate",
      16: "rejected",
      17: "rejected",
      18: "rejected",
      19: "rejected",
      20: "rejected",
      21: "accepted",
      22: "rejected",
    });
  });

  it("gives the reason for each rejected row", async () => {
    const { plan } = await planSample();
    const issue = (row: number) => plan.rows.find((r) => r.row === row)!.issues[0];
    expect(issue(14)).toMatchObject({ field: "code", message: "err.required" });
    expect(issue(16)).toMatchObject({ field: "type", message: "unknownWord", value: "فيلا" });
    expect(issue(17)).toMatchObject({ field: "areaSqm", message: "err.money" });
    expect(issue(18)).toMatchObject({ field: "longitude", message: "err.coordinatePair" });
    expect(issue(19)).toMatchObject({ field: "unitCode", message: "landNoUnits" });
    expect(issue(20)).toMatchObject({ field: "technicalCondition", message: "unknownWord" });
    expect(issue(22)).toMatchObject({ field: "value", message: "err.money" });
  });

  it("groups unit rows into assets and cleans the values", async () => {
    const { plan } = await planSample();
    expect(plan.counts).toMatchObject({ assets: 5, units: 8, duplicate: 1, rejected: 7 });
    const byCode = Object.fromEntries(plan.assets.map((a) => [a.asset.code, a]));

    expect(byCode["DM-LND-002"].asset).toMatchObject({
      areaSqm: "12000",
      estimatedValue: "4750000.50",
      insideUrbanBoundary: false,
    });
    expect(byCode["DM-WHS-001"].units.map((u) => u.code)).toEqual(["W1", "W2", "W3"]);
    expect(byCode["DM-WHS-001"].units[2]).toMatchObject({
      occupancy: "VACANT",
      vacancyStartDate: "2026-09-01",
      type: "SUB_WAREHOUSE",
    });
    const building = byCode["DM-BLD-001"];
    expect(building.asset).toMatchObject({ type: "BUILDING", marketValue: "22000000" });
    expect(building.units.map((u) => [u.code, u.occupancy, u.vacancyStartDate])).toEqual([
      ["101", "OCCUPIED", null],
      ["102", "VACANT", "2026-07-15"],
      ["S1", "OCCUPIED", null],
      ["S2", "VACANT", null],
    ]);
  });

  it("converts the Hijri date and reports both dates", async () => {
    const { plan } = await planSample();
    const row = plan.rows.find((r) => r.row === 21)!;
    expect(row.converted).toEqual([
      { field: "vacancyStartDate", hijri: "1447/03/12", gregorian: "2025-09-04" },
    ]);
    const asset = plan.assets.find((a) => a.asset.code === "DM-WHS-003")!;
    expect(asset.units[0].vacancyStartDate).toBe("2025-09-04");
  });

  it("lists both owners as new", async () => {
    const { plan } = await planSample();
    expect(plan.newOwners).toEqual([
      "شركة الواحة للتطوير العقاري (تجريبي)",
      "مؤسسة النخيل للاستثمار (تجريبي)",
    ]);
  });

  it("sends a code already in the register to the duplicates list with its units", async () => {
    const { plan } = await planSample(["dm-whs-001"]);
    expect(plan.rows.filter((r) => r.status === "duplicate").map((r) => r.row)).toEqual([
      7, 8, 9, 15,
    ]);
    const dup = plan.duplicates.find((d) => d.asset.code === "DM-WHS-001")!;
    expect(dup.reason).toBe("existing");
    expect(dup.units).toHaveLength(3);
    expect(plan.duplicates.find((d) => d.asset.code === "DM-LND-001")!.reason).toBe("inFile");
  });

  it("matches existing owners by name", async () => {
    const file = await readSpreadsheet(new Uint8Array(await readFile(SAMPLE)));
    const columns = suggestColumns(headersOf(file.rows, 3));
    const plan = buildPlan(file.rows, {
      headerRow: 3,
      columns,
      existingCodes: new Set(),
      defaultCity: "riyadh",
      owners: [{ id: "o1", name: "شركة الواحه للتطوير العقاري (تجريبي)" }],
    });
    expect(plan.newOwners).toEqual(["مؤسسة النخيل للاستثمار (تجريبي)"]);
    expect(plan.assets.find((a) => a.asset.code === "DM-LND-001")!.ownerId).toBe("o1");
  });
});

describe("codes repeated in one file", () => {
  const columns = { 0: "ownerName", 1: "code", 2: "type", 3: "areaSqm" } as const;
  const plan = (rows: (string | null)[][]) =>
    buildPlan([["المالك", "رمز الأصل", "نوع الأصل", "المساحة"], ...rows], {
      headerRow: 0,
      columns,
      existingCodes: new Set(),
      defaultCity: "riyadh",
      owners: [],
    });

  it("imports a later row when the first row with that code was rejected", () => {
    const p = plan([
      ["مالك", "X-1", "أرض", "كبيرة"],
      ["مالك", "X-1", "أرض", "100"],
    ]);
    expect(p.rows.map((r) => r.status)).toEqual(["rejected", "accepted"]);
  });

  it("sends a later different row to the duplicates list", () => {
    const p = plan([
      ["مالك", "X-1", "أرض", "100"],
      ["مالك", "x-1", "أرض", "200"],
    ]);
    expect(p.rows.map((r) => r.status)).toEqual(["accepted", "duplicate"]);
    expect(p.duplicates[0].reason).toBe("inFile");
  });
});

describe("cells in columns that do not belong to the asset type (decided 15 December 2026)", () => {
  it("imports the rest of the row and notes what was left out", () => {
    const p = buildPlan(
      [
        ["المالك", "رمز الأصل", "نوع الأصل", "القيمة التقديرية", "داخل النطاق العمراني"],
        ["مالك", "W-1", "مستودع", "500000", null],
        ["مالك", "W-2", "مستودع", null, "نعم"],
        ["مالك", "B-1", "مبنى", "900000", "لا"],
      ],
      {
        headerRow: 0,
        columns: { 0: "ownerName", 1: "code", 2: "type", 3: "value", 4: "insideUrbanBoundary" },
        existingCodes: new Set(),
        defaultCity: "riyadh",
        owners: [],
      },
    );
    expect(p.rows.map((r) => r.status)).toEqual(["accepted", "accepted", "accepted"]);
    // Warehouses have kept a market value since Phase 8, so nothing is left out.
    expect(p.rows[0].notes).toEqual([]);
    expect(p.assets.find((a) => a.asset.code === "W-1")!.asset).toMatchObject({
      marketValue: "500000",
    });
    expect(p.rows[1].notes).toEqual([
      { field: "insideUrbanBoundary", message: "notStoredForType", value: "نعم" },
    ]);
    // The building keeps its value; only the urban boundary is left out.
    expect(p.rows[2].notes).toEqual([
      { field: "insideUrbanBoundary", message: "notStoredForType", value: "لا" },
    ]);
    expect(p.assets.find((a) => a.asset.code === "B-1")!.asset).toMatchObject({
      marketValue: "900000",
    });
  });
});

describe("totals row (decided 15 December 2026)", () => {
  it("skips a totals row quietly but keeps names that only look similar", () => {
    expect(isTotalsRow([null, "الإجمالي", null])).toBe(true);
    expect(isTotalsRow(["إجمالي:", 5400])).toBe(true);
    expect(isTotalsRow(["الإجمالي العام"])).toBe(true);
    expect(isTotalsRow(["Total"])).toBe(true);
    expect(isTotalsRow(["مجموعة النخيل للاستثمار"])).toBe(false);
    expect(isTotalsRow(["شركة الإجمالي"])).toBe(false);
  });

  it("does not report the sample file's totals row", async () => {
    const file = await readSpreadsheet(new Uint8Array(await readFile(SAMPLE)));
    const plan = buildPlan(file.rows, {
      headerRow: 3,
      columns: suggestColumns(headersOf(file.rows, 3)),
      existingCodes: new Set(),
      defaultCity: "riyadh",
      owners: [],
    });
    expect(plan.rows.map((r) => r.row)).not.toContain(23);
    expect(plan.counts.rows).toBe(18);
  });
});

describe("purchase price column (after-pilot item 2)", () => {
  it("is suggested from its Arabic header and read for every asset type", () => {
    const headers = ["المالك", "رمز الأصل", "نوع الأصل", "سعر الشراء"];
    const columns = suggestColumns(headers);
    expect(columns[3]).toBe("purchasePrice");
    const p = buildPlan(
      [headers, ["مالك", "L-1", "أرض", "1,250,000"], ["مالك", "R-1", "استراحة", "٨٠٠٠٠٠"]],
      { headerRow: 0, columns, existingCodes: new Set(), defaultCity: "riyadh", owners: [] },
    );
    expect(p.rows.map((r) => r.status)).toEqual(["accepted", "accepted"]);
    expect(p.assets.map((a) => a.asset.purchasePrice)).toEqual(["1250000", "800000"]);
  });
});
