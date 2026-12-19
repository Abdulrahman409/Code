/**
 * Reading a booking statement (after-pilot item 11, step 2). Pure: the rows of
 * an uploaded file become a plan of new, replaced, unchanged and rejected
 * bookings, which the preview shows and the confirm step saves as shown.
 *
 * - One row per booking. The unit is found by the property code and the unit
 *   code; the unit code may be left out when the property has one unit.
 * - The check-out day comes from its column, or from check-in plus nights.
 *   When both are given they must agree.
 * - Commission comes from its column, or is the gross amount less the payout.
 * - An empty status is a confirmed booking.
 * - A confirmed booking's nights must all fall while the unit is short-term,
 *   and must not overlap another confirmed booking on the unit. A cancelled
 *   booking needs the unit short-term on its check-in day.
 * - The same platform and reference again replaces the booking saved
 *   earlier; the same values again change nothing. Repeated in one file, the
 *   later row is rejected.
 * - Only riyals: a currency column, when mapped, must say riyals.
 * - Guest names and phone numbers are never read: there is no field for them,
 *   and reasons quote only codes, references and words the user must map.
 */

import { matchKey, headerKey } from "@/lib/import/fields";
import { cellText, dateValue, numberText, type Cell } from "@/lib/import/normalize";
import { isTotalsRow } from "@/lib/import/plan";
import type { Grid } from "@/lib/import/read";
import { addDays, daysBetween, type DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { rangesOverlap, type Period } from "./calc";

export const STATEMENT_FIELDS = [
  {
    key: "assetCode",
    headers: ["رمز العقار", "رمز الأصل", "كود العقار", "property code", "asset code"],
  },
  { key: "unitCode", headers: ["رقم الوحدة", "رمز الوحدة", "الوحدة", "unit", "unit code"] },
  { key: "platform", headers: ["المنصة", "القناة", "platform", "channel"] },
  {
    key: "reference",
    headers: ["رقم الحجز", "رمز الحجز", "booking reference", "reference", "confirmation code"],
  },
  {
    key: "checkIn",
    headers: ["تاريخ الدخول", "تاريخ الوصول", "الدخول", "check in", "check-in", "arrival"],
  },
  {
    key: "checkOut",
    headers: ["تاريخ الخروج", "تاريخ المغادرة", "الخروج", "check out", "check-out", "departure"],
  },
  { key: "nights", headers: ["عدد الليالي", "الليالي", "nights"] },
  {
    key: "gross",
    headers: ["المبلغ الإجمالي", "إجمالي المبلغ", "gross amount", "gross", "total amount"],
  },
  {
    key: "commission",
    headers: ["عمولة المنصة", "العمولة", "platform commission", "commission", "platform fee"],
  },
  { key: "payout", headers: ["صافي المبلغ", "المبلغ المحول", "payout", "net payout"] },
  { key: "status", headers: ["الحالة", "حالة الحجز", "status"] },
  { key: "currency", headers: ["العملة", "currency"] },
] as const;

export type StatementField = (typeof STATEMENT_FIELDS)[number]["key"];
export const STATEMENT_FIELD_KEYS = STATEMENT_FIELDS.map((f) => f.key) as StatementField[];

/** Header names that pick the sheet and the header row of a booking file. */
export const STATEMENT_HEADERS = new Set(STATEMENT_FIELDS.flatMap((f) => f.headers.map(headerKey)));

/** Words for each status; the user adds their own on the mapping screen. */
export const STATUS_WORDS: Record<"CONFIRMED" | "CANCELLED", string[]> = {
  CONFIRMED: ["مؤكد", "مؤكدة", "مكتمل", "مكتملة", "confirmed", "completed"],
  CANCELLED: ["ملغي", "ملغى", "ملغاة", "ملغية", "cancelled", "canceled"],
};

const RIYAL_WORDS = ["sar", "ريال", "ريال سعودي", "ر س", "ر.س"].map(matchKey);

/** Column index -> field, or null when the column is not read. */
export type StatementColumns = Record<number, StatementField | null>;
/** File word -> status, chosen by the user. */
export type StatusWords = Record<string, "CONFIRMED" | "CANCELLED">;
/** What the organization saved last time: header text -> field, and status words. */
export type SavedStatementMapping = {
  columns: Record<string, StatementField | null>;
  statuses: StatusWords;
};

export function suggestStatementColumns(
  headers: string[],
  saved?: SavedStatementMapping,
): StatementColumns {
  const result: StatementColumns = {};
  const used = new Set<StatementField>();
  const savedByKey = new Map(
    Object.entries(saved?.columns ?? {}).map(([h, f]) => [headerKey(h), f] as const),
  );
  headers.forEach((header, index) => {
    const key = headerKey(header);
    if (key === "" || !savedByKey.has(key)) return;
    const field = savedByKey.get(key) ?? null;
    if (field !== null && used.has(field)) return;
    result[index] = field;
    if (field) used.add(field);
  });
  headers.forEach((header, index) => {
    if (index in result) return;
    const key = headerKey(header);
    if (key === "") return;
    const field = STATEMENT_FIELDS.find(
      (f) => !used.has(f.key) && f.headers.some((h) => headerKey(h) === key),
    );
    result[index] = field?.key ?? null;
    if (field) used.add(field.key);
  });
  return result;
}

/**
 * Columns the statement still needs. "checkOut" stands for "check-out or
 * nights"; "platform" is not needed when one platform is chosen for the file.
 */
export function missingStatementFields(
  columns: StatementColumns,
  defaultPlatform: string | null,
): StatementField[] {
  const mapped = new Set(Object.values(columns));
  const missing: StatementField[] = [];
  for (const f of ["assetCode", "reference", "checkIn", "gross"] as const) {
    if (!mapped.has(f)) missing.push(f);
  }
  if (!mapped.has("checkOut") && !mapped.has("nights")) missing.push("checkOut");
  if (!mapped.has("platform") && !defaultPlatform) missing.push("platform");
  return missing;
}

export function statusValue(word: string, own: StatusWords = {}) {
  const key = matchKey(word);
  if (key === "") return "CONFIRMED" as const;
  for (const [w, v] of Object.entries(own)) if (matchKey(w) === key) return v;
  for (const [v, words] of Object.entries(STATUS_WORDS)) {
    if (words.some((w) => matchKey(w) === key)) return v as "CONFIRMED" | "CANCELLED";
  }
  return null;
}

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

export type KnownUnit = {
  unitId: string;
  assetId: string;
  assetCode: string;
  unitCode: string;
  periods: Period[];
};

export type KnownBooking = {
  id: string;
  unitId: string;
  platform: string;
  reference: string;
  checkIn: DateText;
  checkOut: DateText;
  gross: number;
  commission: number;
  cancelled: boolean;
};

export type StatementContext = {
  headerRow: number;
  columns: StatementColumns;
  statuses: StatusWords;
  defaultPlatform: string | null;
  units: KnownUnit[];
  /** Saved bookings of the organization the file could touch. */
  bookings: KnownBooking[];
};

export type PlannedBooking = {
  unitId: string;
  assetId: string;
  platform: string;
  reference: string;
  checkIn: DateText;
  checkOut: DateText;
  gross: number;
  commission: number;
  cancelled: boolean;
  /** The saved booking this replaces, or null for a new one. */
  replaces: string | null;
};

/** `message` is a key under "shortTerm.statement.errors" or "form.errors" (prefixed "err."). */
export type StatementIssue = { field: StatementField | null; message: string; value?: string };

export type StatementRow = {
  /** Row number as Excel shows it. */
  row: number;
  status: "new" | "replace" | "unchanged" | "rejected";
  issues: StatementIssue[];
  /** Hijri dates on this row and the Gregorian dates they became. */
  converted: { field: StatementField; hijri: string; gregorian: string }[];
  booking: PlannedBooking | null;
};

export type StatementPlan = {
  rows: StatementRow[];
  counts: { rows: number; new: number; replace: number; unchanged: number; rejected: number };
  /** Status words the mapping does not know yet. */
  unknownStatuses: string[];
};

const MONEY = /^\d+(\.\d{1,2})?$/;

function money(cell: Cell): number | null | "bad" {
  const text = numberText(cell, "sar");
  if (text === "") return null;
  return MONEY.test(text) ? toHalalas(text) : "bad";
}

/** The saved spelling of a platform name, so "airbnb" and "Airbnb" are one platform. */
function platformName(word: string, known: string[]): string {
  const key = matchKey(word);
  return known.find((p) => matchKey(p) === key) ?? word;
}

const bookingKey = (platform: string, reference: string) =>
  `${matchKey(platform)}\u0000${reference}`;

export function buildStatementPlan(grid: Grid, ctx: StatementContext): StatementPlan {
  const byField = new Map<StatementField, number>();
  for (const [index, field] of Object.entries(ctx.columns)) {
    if (field) byField.set(field, Number(index));
  }
  const cellOf = (cells: Cell[], f: StatementField): Cell => {
    const i = byField.get(f);
    return i === undefined ? null : (cells[i] ?? null);
  };

  const unitsByAsset = new Map<string, KnownUnit[]>();
  for (const u of ctx.units) {
    const key = u.assetCode.toUpperCase();
    unitsByAsset.set(key, [...(unitsByAsset.get(key) ?? []), u]);
  }
  const saved = new Map(ctx.bookings.map((b) => [bookingKey(b.platform, b.reference), b]));
  const platforms = [...new Set(ctx.bookings.map((b) => b.platform))];
  const accepted: PlannedBooking[] = [];
  const seen = new Set<string>();
  const unknownStatuses: string[] = [];
  const rows: StatementRow[] = [];

  for (let r = ctx.headerRow + 1; r < grid.length; r++) {
    const cells = grid[r] ?? [];
    const read = [...byField.values()].map((i) => cellText(cells[i] ?? null));
    if (read.every((t) => t === "")) continue;
    if (isTotalsRow([...byField.values()].map((i) => cells[i] ?? null))) continue;

    const issues: StatementIssue[] = [];
    const converted: StatementRow["converted"] = [];
    const fail = (field: StatementField | null, message: string, value?: string) =>
      issues.push(value === undefined ? { field, message } : { field, message, value });

    // The unit.
    const assetCode = cellText(cellOf(cells, "assetCode"));
    const unitCode = cellText(cellOf(cells, "unitCode"));
    let unit: KnownUnit | null = null;
    if (assetCode === "") fail("assetCode", "err.required");
    else {
      const units = unitsByAsset.get(assetCode.toUpperCase()) ?? [];
      if (units.length === 0) fail("assetCode", "unitNotFound", assetCode);
      else if (unitCode === "") {
        if (units.length === 1) unit = units[0];
        else fail("unitCode", "unitRequired", assetCode);
      } else {
        unit = units.find((u) => u.unitCode.toUpperCase() === unitCode.toUpperCase()) ?? null;
        if (!unit) fail("unitCode", "unitNotFound", `${assetCode} / ${unitCode}`);
      }
    }

    // Platform and reference.
    const platformCell = cellText(cellOf(cells, "platform"));
    const platformWord = platformCell || ctx.defaultPlatform || "";
    if (platformWord === "") fail("platform", "err.required");
    else if (platformWord.length > 60) fail("platform", "err.tooLong");
    const platform = platformWord ? platformName(platformWord, platforms) : "";
    const reference = cellText(cellOf(cells, "reference"));
    if (reference === "") fail("reference", "err.required");
    else if (reference.length > 100) fail("reference", "err.tooLong");

    // Dates.
    const dateOf = (f: StatementField): DateText | null | "bad" => {
      const d = dateValue(cellOf(cells, f));
      if (!d.ok) return "bad";
      if (d.value === "") return null;
      if (d.hijri) converted.push({ field: f, hijri: d.hijri, gregorian: d.value });
      return d.value;
    };
    const checkIn = dateOf("checkIn");
    if (checkIn === null) fail("checkIn", "err.required");
    else if (checkIn === "bad") fail("checkIn", "err.date");
    const outCell = byField.has("checkOut") ? dateOf("checkOut") : null;
    if (outCell === "bad") fail("checkOut", "err.date");
    const nightsText = numberText(cellOf(cells, "nights"));
    let nights: number | null = null;
    if (nightsText !== "") {
      if (/^\d{1,3}$/.test(nightsText) && Number(nightsText) >= 1) nights = Number(nightsText);
      else fail("nights", "nights");
    }
    let checkOut: DateText | null = null;
    if (typeof checkIn === "string" && checkIn !== "bad") {
      if (typeof outCell === "string" && outCell !== "bad") {
        checkOut = outCell;
        if (daysBetween(checkIn, checkOut) <= 0) fail("checkOut", "checkOutBeforeIn");
        else if (nights !== null && daysBetween(checkIn, checkOut) !== nights) {
          fail("nights", "nightsMismatch");
        }
      } else if (outCell === null) {
        if (nights !== null) checkOut = addDays(checkIn, nights);
        else if (nightsText === "") fail("checkOut", "err.required");
      }
    }

    // Amounts.
    const gross = money(cellOf(cells, "gross"));
    if (gross === null) fail("gross", "err.required");
    else if (gross === "bad") fail("gross", "err.money");
    let commission = 0;
    const commissionCell = money(cellOf(cells, "commission"));
    const payoutCell = money(cellOf(cells, "payout"));
    if (commissionCell === "bad") fail("commission", "err.money");
    else if (commissionCell !== null) commission = commissionCell;
    else if (payoutCell === "bad") fail("payout", "err.money");
    else if (payoutCell !== null && typeof gross === "number") {
      if (payoutCell > gross) fail("payout", "payoutAboveGross");
      else commission = gross - payoutCell;
    }
    if (typeof gross === "number" && commission > gross) fail("commission", "commissionAboveGross");

    // Status and currency.
    const statusWord = cellText(cellOf(cells, "status"));
    const status = statusValue(statusWord, ctx.statuses);
    if (status === null) {
      fail("status", "unknownStatus", statusWord);
      if (!unknownStatuses.some((w) => matchKey(w) === matchKey(statusWord))) {
        unknownStatuses.push(statusWord);
      }
    }
    const currency = cellText(cellOf(cells, "currency"));
    if (currency !== "" && !RIYAL_WORDS.includes(matchKey(currency))) {
      fail("currency", "currency", currency);
    }

    const row = r + 1;
    if (issues.length > 0 || !unit || typeof checkIn !== "string" || !checkOut) {
      rows.push({ row, status: "rejected", issues, converted, booking: null });
      continue;
    }

    const cancelled = status === "CANCELLED";
    const key = bookingKey(platform, reference);
    const earlier = saved.get(key) ?? null;
    const inPeriod = cancelled
      ? unit.periods.some((p) =>
          rangesOverlap(checkIn, addDays(checkIn, 1), p.startDate, p.endDate),
        )
      : unit.periods.some(
          (p) => checkIn >= p.startDate && (p.endDate === null || checkOut! <= p.endDate),
        );
    if (seen.has(key)) fail("reference", "repeatedInFile", reference);
    else if (!inPeriod) fail("checkIn", "notShortTerm");
    else if (!cancelled) {
      const clash = [
        ...ctx.bookings.filter((b) => b.id !== earlier?.id),
        ...accepted.map((b) => ({ ...b, id: "" })),
      ].find(
        (b) =>
          b.unitId === unit!.unitId &&
          !b.cancelled &&
          rangesOverlap(checkIn, checkOut!, b.checkIn, b.checkOut),
      );
      if (clash) fail("checkIn", "overlapsBooking", clash.reference);
    }
    if (issues.length > 0) {
      rows.push({ row, status: "rejected", issues, converted, booking: null });
      continue;
    }
    seen.add(key);

    const booking: PlannedBooking = {
      unitId: unit.unitId,
      assetId: unit.assetId,
      platform: earlier?.platform ?? platform,
      reference,
      checkIn,
      checkOut,
      gross: gross as number,
      commission,
      cancelled,
      replaces: earlier?.id ?? null,
    };
    accepted.push(booking);
    const same =
      earlier &&
      earlier.unitId === booking.unitId &&
      earlier.checkIn === booking.checkIn &&
      earlier.checkOut === booking.checkOut &&
      earlier.gross === booking.gross &&
      earlier.commission === booking.commission &&
      earlier.cancelled === booking.cancelled;
    rows.push({
      row,
      status: same ? "unchanged" : earlier ? "replace" : "new",
      issues: [],
      converted,
      booking,
    });
  }

  const count = (s: StatementRow["status"]) => rows.filter((x) => x.status === s).length;
  return {
    rows,
    counts: {
      rows: rows.length,
      new: count("new"),
      replace: count("replace"),
      unchanged: count("unchanged"),
      rejected: count("rejected"),
    },
    unknownStatuses,
  };
}
