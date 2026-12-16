import ExcelJS from "exceljs";

/**
 * Builds an Excel file from report tables (Phase 9, FR-18).
 *
 * Each sheet has the report title, one or more note lines, then a table with
 * a header row (filters on, frozen while scrolling) and an optional total row.
 * Values keep their type so Excel can sort, filter and add them up:
 * - money: integer halalas, written as riyals with two decimals
 * - decimal: a decimal string from the database (area, price per m2)
 * - percent: a percentage such as 25 or "2.5", written as a real percentage
 * - date: "YYYY-MM-DD", written as a date
 * - int and text as they are. "code" is text that reads left to right.
 * null leaves the cell empty.
 */

export type Kind = "text" | "code" | "int" | "money" | "decimal" | "percent" | "date";

export type Value = string | number | null;
/** A cell that overrides its column's kind (a mixed "value" column). */
export type TypedValue = { kind: Kind; value: Value };
export type CellInput = Value | TypedValue;

export type Column = { header: string; kind: Kind; width?: number };

export type SheetSpec = {
  name: string;
  title: string;
  notes?: string[];
  columns: Column[];
  rows: CellInput[][];
  total?: CellInput[];
};

const FORMAT: Partial<Record<Kind, string>> = {
  int: "#,##0",
  money: "#,##0.00",
  decimal: "#,##0.00",
  date: "yyyy-mm-dd",
};

function isTyped(cell: CellInput): cell is TypedValue {
  return typeof cell === "object" && cell !== null;
}

/** The value Excel stores, and its number format. */
export function excelValue(
  kind: Kind,
  value: Value,
): { value: ExcelJS.CellValue; numFmt?: string } {
  if (value === null || value === "") return { value: null };
  switch (kind) {
    case "money":
      return { value: Number(value) / 100, numFmt: FORMAT.money };
    case "decimal":
    case "int":
      return { value: Number(value), numFmt: FORMAT[kind] };
    case "percent": {
      const n = Number(value);
      return { value: n / 100, numFmt: Number.isInteger(n) ? "0%" : "0.00%" };
    }
    case "date": {
      const [y, m, d] = String(value).split("-").map(Number);
      return { value: new Date(Date.UTC(y, m - 1, d)), numFmt: FORMAT.date };
    }
    default:
      return { value: String(value) };
  }
}

/** Excel refuses some characters in sheet names and allows 31 characters. */
export function sheetName(name: string, taken: Set<string>): string {
  const base =
    name
      .replace(/[[\]:*?/\\]/g, " ")
      .trim()
      .slice(0, 31) || "Sheet";
  let out = base;
  for (let i = 2; taken.has(out.toLowerCase()); i++) {
    const suffix = ` ${i}`;
    out = base.slice(0, 31 - suffix.length) + suffix;
  }
  taken.add(out.toLowerCase());
  return out;
}

function width(column: Column, rows: CellInput[][], index: number): number {
  if (column.width) return column.width;
  let longest = column.header.length;
  for (const row of rows) {
    const cell = row[index];
    const value = isTyped(cell) ? cell.value : cell;
    if (value === null || value === undefined) continue;
    const text = column.kind === "money" ? (Number(value) / 100).toFixed(2) + "000" : String(value);
    longest = Math.max(longest, text.length);
  }
  return Math.min(Math.max(longest + 2, 8), 60);
}

const GREY = { argb: "FFF3F4F6" };
const LINE = { style: "thin" as const, color: { argb: "FFD1D5DB" } };

function addSheet(book: ExcelJS.Workbook, spec: SheetSpec, rtl: boolean, taken: Set<string>) {
  const notes = spec.notes ?? [];
  const headerRow = notes.length + 3; // title, notes, one blank row, header
  const sheet = book.addWorksheet(sheetName(spec.name, taken), {
    views: [{ rightToLeft: rtl, state: "frozen", ySplit: headerRow }],
  });
  spec.columns.forEach((c, i) => {
    sheet.getColumn(i + 1).width = width(c, spec.rows, i);
  });

  const title = sheet.getCell(1, 1);
  title.value = spec.title;
  title.font = { bold: true, size: 13 };
  notes.forEach((note, i) => {
    const cell = sheet.getCell(2 + i, 1);
    cell.value = note;
    cell.font = { color: { argb: "FF4B5563" } };
  });

  const header = sheet.getRow(headerRow);
  spec.columns.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: GREY };
    cell.border = { bottom: LINE };
    cell.alignment = { vertical: "middle", wrapText: true };
  });

  const write = (rowNumber: number, cells: CellInput[]) => {
    const row = sheet.getRow(rowNumber);
    spec.columns.forEach((column, i) => {
      const input = cells[i] ?? null;
      const kind = isTyped(input) ? input.kind : column.kind;
      const { value, numFmt } = excelValue(kind, isTyped(input) ? input.value : input);
      const cell = row.getCell(i + 1);
      cell.value = value;
      if (numFmt) cell.numFmt = numFmt;
      if (kind === "code") cell.alignment = { readingOrder: "ltr" };
    });
    return row;
  };

  spec.rows.forEach((cells, i) => write(headerRow + 1 + i, cells));
  if (spec.columns.length > 0) {
    sheet.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: headerRow + Math.max(spec.rows.length, 1), column: spec.columns.length },
    };
  }
  if (spec.total) {
    const row = write(headerRow + 1 + spec.rows.length, spec.total);
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { bold: true };
      cell.border = { top: LINE };
    });
  }
}

/** The finished .xlsx file. Sheets read right to left when `rtl` is true. */
export async function buildWorkbook(sheets: SheetSpec[], rtl: boolean): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const taken = new Set<string>();
  for (const spec of sheets) addSheet(book, spec, rtl, taken);
  return Buffer.from(await book.xlsx.writeBuffer());
}
