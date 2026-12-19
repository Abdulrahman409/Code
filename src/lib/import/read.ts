import ExcelJS from "exceljs";
import { IMPORT_FIELDS, headerKey } from "./fields";
import { cellText, type Cell } from "./normalize";

/**
 * Reads an uploaded spreadsheet into a plain grid of cells.
 *
 * A workbook may hold several sheets (a summary page, then the register).
 * Without a chosen sheet, the one whose header row matches the most known
 * column names is read; the user can pick another on the mapping screen.
 * Formulas give their last saved result (or
 * empty when the file has none). Rows and columns are counted from zero here;
 * reports add one so they match the numbers Excel shows.
 */

export type Grid = Cell[][];

export type SheetFile = {
  kind: "xlsx" | "csv";
  sheetName: string | null;
  /** Every sheet in the workbook, in order (empty for CSV). */
  sheetNames: string[];
  rows: Grid;
};

export class ImportFileError extends Error {
  constructor(public readonly code: "unreadable" | "empty" | "tooManyRows") {
    super(code);
  }
}

/** Upper limit on data rows, to keep one import a reviewable size. */
export const MAX_ROWS = 5000;

const XLSX_MAGIC = [0x50, 0x4b, 0x03, 0x04];

/** Decides the format from the content: an .xlsx file is a ZIP archive; anything else must be text. */
export function detectKind(bytes: Uint8Array): "xlsx" | "csv" | null {
  if (XLSX_MAGIC.every((b, i) => bytes[i] === b)) return "xlsx";
  // CSV: valid UTF-8 text without NUL bytes.
  if (bytes.includes(0)) return null;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return "csv";
  } catch {
    return null;
  }
}

function excelCell(value: ExcelJS.CellValue): Cell {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "object") {
    if ("formula" in value || "sharedFormula" in value) {
      const result = (value as { result?: unknown }).result;
      if (result === undefined || result === null || typeof result === "object") {
        return result instanceof Date ? result : null;
      }
      return result as Cell;
    }
    if ("richText" in value) return value.richText.map((r) => r.text).join("");
    if ("text" in value) return String(value.text);
    if ("error" in value) return null;
  }
  return null;
}

function sheetGrid(sheet: ExcelJS.Worksheet): Grid {
  if (sheet.rowCount > MAX_ROWS + 50) throw new ImportFileError("tooManyRows");
  const rows: Grid = [];
  const width = sheet.columnCount;
  for (let r = 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const cells: Cell[] = [];
    for (let c = 1; c <= width; c++) cells.push(excelCell(row.getCell(c).value));
    rows.push(cells);
  }
  return rows;
}

async function readXlsx(
  bytes: Uint8Array,
  wanted: string | null | undefined,
  known: Set<string>,
): Promise<SheetFile> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  } catch {
    throw new ImportFileError("unreadable");
  }
  const sheets = workbook.worksheets;
  if (sheets.length === 0) throw new ImportFileError("empty");
  const sheetNames = sheets.map((s) => s.name);

  const named = wanted ? sheets.find((s) => s.name === wanted) : undefined;
  if (named) return { kind: "xlsx", sheetName: named.name, sheetNames, rows: sheetGrid(named) };

  // No choice yet (or the chosen sheet is gone): take the best-matching sheet.
  let best: { sheet: ExcelJS.Worksheet; rows: Grid; score: number } | null = null;
  for (const sheet of sheets) {
    if (sheet.rowCount > MAX_ROWS + 50) continue;
    const rows = sheetGrid(sheet);
    const score = headerScore(rows, known);
    if (!best || score > best.score) best = { sheet, rows, score };
  }
  if (!best) throw new ImportFileError("tooManyRows");
  return { kind: "xlsx", sheetName: best.sheet.name, sheetNames, rows: best.rows };
}

/** RFC 4180 CSV: quoted fields, doubled quotes, commas or semicolons. */
export function parseCsv(text: string): Grid {
  const body = text.replace(/^﻿/, "");
  const firstLine = body.split(/\r?\n/, 1)[0] ?? "";
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: Grid = [];
  let row: Cell[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quoted) {
      if (ch === '"' && body[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === delimiter) {
      row.push(field === "" ? null : field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && body[i + 1] === "\n") i++;
      row.push(field === "" ? null : field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field === "" ? null : field);
    rows.push(row);
  }
  return rows;
}

/** `known`: header names that pick the sheet (the register's by default; bookings pass their own). */
export async function readSpreadsheet(
  bytes: Uint8Array,
  sheetName?: string | null,
  known: Set<string> = KNOWN_HEADERS,
): Promise<SheetFile> {
  const kind = detectKind(bytes);
  if (kind === null) throw new ImportFileError("unreadable");
  const file: SheetFile =
    kind === "xlsx"
      ? await readXlsx(bytes, sheetName, known)
      : { kind, sheetName: null, sheetNames: [], rows: parseCsv(new TextDecoder().decode(bytes)) };
  if (file.rows.length > MAX_ROWS + 50) throw new ImportFileError("tooManyRows");
  if (!file.rows.some((r) => r.some((c) => cellText(c) !== ""))) {
    throw new ImportFileError("empty");
  }
  return file;
}

// ---------------------------------------------------------------------------
// Header row
// ---------------------------------------------------------------------------

const KNOWN_HEADERS = new Set(IMPORT_FIELDS.flatMap((f) => f.headers.map(headerKey)));

/**
 * Finds the header row: owner files often start with a title and a date.
 * Looks at the first 20 rows and takes the one with the most cells that
 * match a known column name; if none match, the first row with three or
 * more text cells. The user can change it on the mapping screen.
 */
function rowScore(row: Cell[], known: Set<string>): number {
  return row.filter((c) => known.has(headerKey(cellText(c)))).length;
}

/** Known column names in the best of the first 20 rows; used to pick a sheet. */
export function headerScore(rows: Grid, known: Set<string> = KNOWN_HEADERS): number {
  return Math.max(0, ...rows.slice(0, 20).map((r) => rowScore(r, known)));
}

export function detectHeaderRow(rows: Grid, known: Set<string> = KNOWN_HEADERS): number {
  let best = -1;
  let bestScore = 0;
  const limit = Math.min(rows.length, 20);
  for (let r = 0; r < limit; r++) {
    const score = rowScore(rows[r], known);
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  if (bestScore >= 2) return best;
  for (let r = 0; r < limit; r++) {
    const texts = rows[r].filter((c) => typeof c === "string" && cellText(c) !== "");
    if (texts.length >= 3) return r;
  }
  return 0;
}

/** Header texts of the chosen row, padded to the widest row. */
export function headersOf(rows: Grid, headerRow: number): string[] {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const row = rows[headerRow] ?? [];
  return Array.from({ length: width }, (_, i) => cellText(row[i] ?? null));
}
