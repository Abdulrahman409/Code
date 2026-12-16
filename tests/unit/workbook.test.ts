import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildWorkbook, excelValue, sheetName, type SheetSpec } from "@/lib/export/workbook";

/** The Excel builder for report exports (Phase 9, FR-18). */

describe("cell values", () => {
  it("writes halalas as riyals with two decimals", () => {
    expect(excelValue("money", 1_234_550)).toEqual({ value: 12_345.5, numFmt: "#,##0.00" });
  });
  it("writes percentages as real percentages", () => {
    expect(excelValue("percent", 25)).toEqual({ value: 0.25, numFmt: "0%" });
    expect(excelValue("percent", "2.5")).toEqual({ value: 0.025, numFmt: "0.00%" });
  });
  it("writes dates as dates, at midnight UTC so no time zone moves the day", () => {
    const { value, numFmt } = excelValue("date", "2026-12-31");
    expect(value).toEqual(new Date(Date.UTC(2026, 11, 31)));
    expect(numFmt).toBe("yyyy-mm-dd");
  });
  it("leaves missing values empty, never zero", () => {
    expect(excelValue("money", null)).toEqual({ value: null });
    expect(excelValue("decimal", "")).toEqual({ value: null });
  });
  it("keeps text that looks like a formula as text", () => {
    expect(excelValue("text", "=1+1")).toEqual({ value: "=1+1" });
  });
});

describe("sheet names", () => {
  it("removes characters Excel refuses, cuts to 31 and keeps names unique", () => {
    const taken = new Set<string>();
    expect(sheetName("a/b:c", taken)).toBe("a b c");
    const long = "x".repeat(40);
    expect(sheetName(long, taken)).toBe("x".repeat(31));
    expect(sheetName(long, taken)).toBe("x".repeat(29) + " 2");
  });
});

describe("workbook", () => {
  const spec: SheetSpec = {
    name: "تقرير",
    title: "تقرير المتأخرات",
    notes: ["حتى 2026-12-16"],
    columns: [
      { header: "الأصل", kind: "code" },
      { header: "المبلغ (ريال)", kind: "money" },
      { header: "التاريخ", kind: "date" },
    ],
    rows: [
      ["A-1", 150_000, "2026-01-31"],
      ["A-2", null, null],
    ],
    total: ["الإجمالي", 150_000, null],
  };

  it("lays out title, notes, header, rows and total, right to left", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await buildWorkbook([spec], true)) as unknown as ExcelJS.Buffer);
    const sheet = book.worksheets[0];
    expect(sheet.name).toBe("تقرير");
    expect(sheet.views[0]).toMatchObject({ rightToLeft: true, state: "frozen", ySplit: 4 });
    expect(sheet.getCell("A1").value).toBe("تقرير المتأخرات");
    expect(sheet.getCell("A2").value).toBe("حتى 2026-12-16");
    expect(sheet.getRow(4).values).toEqual([, "الأصل", "المبلغ (ريال)", "التاريخ"]);
    expect(sheet.getCell("B5").value).toBe(1500);
    expect(sheet.getCell("C5").value).toEqual(new Date(Date.UTC(2026, 0, 31)));
    expect(sheet.getCell("B6").value).toBeNull();
    expect(sheet.getCell("A7").value).toBe("الإجمالي");
    expect(sheet.getCell("B7").value).toBe(1500);
    expect(sheet.getCell("B7").font?.bold).toBe(true);
  });

  it("reads left to right for English", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await buildWorkbook([spec], false)) as unknown as ExcelJS.Buffer);
    expect(book.worksheets[0].views[0].rightToLeft).toBe(false);
  });
});
