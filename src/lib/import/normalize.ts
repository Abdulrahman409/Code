/**
 * Cleans the values read from an owner's spreadsheet so they can go through
 * the same checks as the register forms.
 *
 * Spreadsheets mix Arabic and Western digits, thousands separators, real date
 * cells and dates typed as text, sometimes in the Hijri calendar. Each helper
 * here turns one of those into the plain text the form schemas expect.
 * Nothing here decides whether a value is valid; the schemas do that.
 */

/** A cell as read from the file: text, a number, a real date, or empty. */
export type Cell = string | number | boolean | Date | null;

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const EXTENDED_ARABIC_INDIC = "۰۱۲۳۴۵۶۷۸۹";

/** Arabic-Indic and Persian digits to 0-9; Arabic decimal and thousands marks to "." and ",". */
export function westernDigits(text: string): string {
  let out = "";
  for (const ch of text) {
    const a = ARABIC_INDIC.indexOf(ch);
    const e = EXTENDED_ARABIC_INDIC.indexOf(ch);
    if (a >= 0) out += String(a);
    else if (e >= 0) out += String(e);
    else if (ch === "٫") out += ".";
    else if (ch === "٬") out += ",";
    else out += ch;
  }
  return out;
}

/** Any cell as trimmed text with Western digits. Empty becomes "". */
export function cellText(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return isoDate(cell);
  if (typeof cell === "number") return Number.isFinite(cell) ? String(cell) : "";
  if (typeof cell === "boolean") return cell ? "TRUE" : "FALSE";
  return westernDigits(cell)
    .replace(/[‎‏‪-‮ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const UNIT_WORDS = {
  sqm: /^(م2|م²|م ٢|متر مربع|مترمربع|متر|م|sqm|m2)\s*|\s*(م2|م²|م ٢|متر مربع|مترمربع|متر|م|sqm|m2)\.?$/iu,
  sar: /^(ريال|ر\.?\s?س\.?|sar)\s*|\s*(ريال سعودي|ريال|ر\.?\s?س\.?|sar)$/iu,
};

/**
 * A number cell or numeric text, as a plain decimal string.
 * Removes thousands separators only when they are in the right places
 * ("4,750,000.50"), so "4,75" is left as it is and fails the check.
 */
export function numberText(cell: Cell, unit?: "sqm" | "sar"): string {
  let text = cellText(cell);
  if (text === "") return "";
  // The unit the column is in may be written beside the number; any other word stays and fails.
  if (unit) text = text.replace(UNIT_WORDS[unit], "").trim();
  const compact = text.replace(/\s/g, "");
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(compact)) return compact.replace(/,/g, "");
  return compact;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

export type DateResult =
  { ok: true; value: string; hijri: string | null } | { ok: false; value: string };

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** Date as yyyy-mm-dd, read in UTC (Excel date cells carry no time zone). */
export function isoDate(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function validGregorian(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return isoDate(date);
}

/** Excel stores dates as days since 30 December 1899. */
function fromExcelSerial(serial: number): string | null {
  if (!Number.isInteger(serial) || serial < 1 || serial > 2958465) return null;
  return isoDate(new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000));
}

const umalqura = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
  timeZone: "UTC",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

function hijriParts(date: Date) {
  const parts = umalqura.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

/**
 * Hijri (Umm al-Qura) date to Gregorian yyyy-mm-dd, or null if that day does
 * not exist. Uses the calendar built into the runtime: start from an estimate
 * and step day by day until the Umm al-Qura date matches.
 */
export function hijriToGregorian(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 30) return null;
  // Day 1 of 1 Muharram 1 AH is about 16 July 622; a Hijri year is about 354.367 days.
  const approxDays = (y - 1) * 354.367 + (m - 1) * 29.53 + (d - 1);
  const estimate = Date.UTC(622, 6, 16) + Math.round(approxDays) * 86_400_000;
  for (let offset = -20; offset <= 20; offset++) {
    const candidate = new Date(estimate + offset * 86_400_000);
    const h = hijriParts(candidate);
    if (h.y === y && h.m === m && h.d === d) return isoDate(candidate);
  }
  return null;
}

/** Years from 1300 to 1500 are Hijri; Gregorian dates in the register are later. */
const isHijriYear = (y: number) => y >= 1300 && y <= 1500;

function fromParts(y: number, m: number, d: number): DateResult | null {
  if (isHijriYear(y)) {
    const value = hijriToGregorian(y, m, d);
    return value ? { ok: true, value, hijri: `${y}/${pad(m)}/${pad(d)}` } : null;
  }
  const value = validGregorian(y, m, d);
  return value ? { ok: true, value, hijri: null } : null;
}

/**
 * A date from a cell: a real date cell, an Excel serial number, or text as
 * yyyy-mm-dd, yyyy/mm/dd or dd/mm/yyyy (day first, as written in Saudi
 * Arabia). Hijri years are converted to Gregorian and the original is kept
 * for the report. Anything else is returned unchanged, marked not ok.
 */
export function dateValue(cell: Cell): DateResult | { ok: true; value: ""; hijri: null } {
  if (cell instanceof Date) return { ok: true, value: isoDate(cell), hijri: null };
  if (typeof cell === "number") {
    const value = fromExcelSerial(cell);
    return value ? { ok: true, value, hijri: null } : { ok: false, value: String(cell) };
  }
  const text = cellText(cell)
    .replace(/\s*(هـ|ه|م)\.?$/u, "")
    .trim();
  if (text === "") return { ok: true, value: "", hijri: null };

  // A date cell read as text may carry a time ("2026-09-01T00:00:00.000Z").
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(text);
  if (match) {
    const r = fromParts(Number(match[1]), Number(match[2]), Number(match[3]));
    if (r) return r;
  }
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(text);
  if (match) {
    const r = fromParts(Number(match[3]), Number(match[2]), Number(match[1]));
    if (r) return r;
  }
  return { ok: false, value: text };
}
