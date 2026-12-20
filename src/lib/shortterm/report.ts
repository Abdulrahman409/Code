import "server-only";
import type { ScopedDb } from "@/lib/db/scoped";
import { fromDbDate, toDbDate, type DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { WHOLE, type ShareLens } from "@/lib/shares/lens";
import {
  addUpShared,
  availableNights,
  bookedIn,
  byPlatform,
  monthBounds,
  monthOf,
  monthsBetween,
  shareFigures,
  shortTermOnDay,
  type MonthFigures,
  type MonthText,
  type MonthTotals,
  type Period,
  type StayBooking,
} from "./calc";

/**
 * The short-term rentals page and its Excel file (after-pilot item 11 step 3):
 * every short-term unit of the approved properties the user may see, for one
 * month, with the platform split and the twelve months up to that month.
 * Rules: src/lib/shortterm/calc.ts. An expense counts for a unit when it names
 * the unit. On a property with only one unit, an expense left on the whole
 * property also counts for that unit when dated on a day the unit is
 * short-term (decided 20 December 2026). An owner account sees the money of a co-owned property by share;
 * nights and rates stay the property's own.
 */

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
/** How many months back the month picker goes. */
const PICKER_MONTHS = 24;
const TREND_MONTHS = 12;

/** The month from the address, or null when it is not a month up to the current one. */
export function monthParam(value: unknown, today: DateText): MonthText | null {
  if (typeof value !== "string" || !MONTH.test(value)) return null;
  return value <= monthOf(today) ? value : null;
}

function monthsBack(last: MonthText, count: number): MonthText {
  let m = last;
  for (let i = 1; i < count; i++) {
    const [y, mo] = m.split("-").map(Number);
    m = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`;
  }
  return m;
}

export type ShortTermUnitRow = {
  assetId: string;
  assetCode: string;
  assetName: string | null;
  unitId: string;
  unitCode: string;
  share: { parts: number; total: number } | null;
  figures: MonthFigures;
};

export async function shortTermReport(
  db: ScopedDb,
  month: MonthText,
  today: DateText,
  lens: ShareLens = WHOLE,
) {
  const first = monthsBack(month, TREND_MONTHS);
  const from = monthBounds(first).first;
  const to = monthBounds(month).next;

  const periods = await db.shortTermPeriod.findMany({
    select: { assetId: true, unitId: true, startDate: true, endDate: true },
  });
  const assets = await db.asset.findMany({
    where: { id: { in: [...new Set(periods.map((p) => p.assetId))] }, reviewStatus: "APPROVED" },
    select: { id: true, code: true, name: true },
  });
  const approved = new Map(assets.map((a) => [a.id, a]));
  const own = periods.filter((p) => approved.has(p.assetId));
  const unitIds = [...new Set(own.map((p) => p.unitId))];

  // Properties with a single unit: their whole-property expenses count for it.
  const allUnits = await db.unit.findMany({
    where: { assetId: { in: [...new Set(own.map((p) => p.assetId))] } },
    select: { id: true, assetId: true },
  });
  const unitsOfAsset = new Map<string, string[]>();
  for (const u of allUnits)
    unitsOfAsset.set(u.assetId, [...(unitsOfAsset.get(u.assetId) ?? []), u.id]);
  const soleUnit = new Map<string, string>();
  for (const [assetId, ids] of unitsOfAsset) if (ids.length === 1) soleUnit.set(assetId, ids[0]);

  const [units, bookings, expenses, wholeExpenses] = await Promise.all([
    db.unit.findMany({
      where: { id: { in: unitIds } },
      select: { id: true, assetId: true, code: true },
    }),
    db.booking.findMany({
      where: {
        unitId: { in: unitIds },
        checkIn: { lt: toDbDate(to) },
        checkOut: { gt: toDbDate(from) },
      },
      select: {
        unitId: true,
        platform: true,
        checkIn: true,
        checkOut: true,
        grossAmount: true,
        commission: true,
        status: true,
      },
    }),
    db.expense.findMany({
      where: { unitId: { in: unitIds }, date: { gte: toDbDate(from), lt: toDbDate(to) } },
      select: { unitId: true, date: true, amount: true },
    }),
    soleUnit.size > 0
      ? db.expense.findMany({
          where: {
            assetId: { in: [...soleUnit.keys()] },
            unitId: null,
            date: { gte: toDbDate(from), lt: toDbDate(to) },
          },
          select: { assetId: true, date: true, amount: true },
        })
      : Promise.resolve([]),
  ]);

  const periodsOf = new Map<string, Period[]>();
  for (const p of own) {
    const list = periodsOf.get(p.unitId) ?? [];
    list.push({
      startDate: fromDbDate(p.startDate),
      endDate: p.endDate ? fromDbDate(p.endDate) : null,
    });
    periodsOf.set(p.unitId, list);
  }
  const staysOf = new Map<string, StayBooking[]>();
  for (const b of bookings) {
    const list = staysOf.get(b.unitId) ?? [];
    list.push({
      platform: b.platform,
      checkIn: fromDbDate(b.checkIn),
      checkOut: fromDbDate(b.checkOut),
      gross: toHalalas(b.grossAmount),
      commission: toHalalas(b.commission),
      cancelled: b.status === "CANCELLED",
    });
    staysOf.set(b.unitId, list);
  }
  const spent = new Map<string, number>();
  for (const e of expenses) {
    const key = `${e.unitId}|${monthOf(fromDbDate(e.date))}`;
    spent.set(key, (spent.get(key) ?? 0) + toHalalas(e.amount));
  }
  for (const e of wholeExpenses) {
    const unitId = soleUnit.get(e.assetId);
    const day = fromDbDate(e.date);
    if (!unitId || !shortTermOnDay(periodsOf.get(unitId) ?? [], day)) continue;
    const key = `${unitId}|${monthOf(day)}`;
    spent.set(key, (spent.get(key) ?? 0) + toHalalas(e.amount));
  }

  const totalsFor = (unitId: string, m: MonthText): MonthTotals => {
    const booked = bookedIn(staysOf.get(unitId) ?? [], m);
    return {
      bookedNights: booked.nights,
      availableNights: availableNights(periodsOf.get(unitId) ?? [], m),
      gross: booked.gross,
      commission: booked.commission,
      expenses: spent.get(`${unitId}|${m}`) ?? 0,
    };
  };
  const touches = (t: MonthTotals) =>
    t.availableNights > 0 || t.bookedNights > 0 || t.gross > 0 || t.expenses > 0;

  const sorted = units
    .map((u) => ({ ...u, asset: approved.get(u.assetId)! }))
    .sort((a, b) => a.asset.code.localeCompare(b.asset.code) || a.code.localeCompare(b.code));
  const monthRows = (m: MonthText) =>
    sorted.flatMap((u) => {
      const whole = totalsFor(u.id, m);
      if (!touches(whole)) return [];
      return [{ u, whole, shared: shareFigures(whole, (h) => lens.part(u.assetId, h)) }];
    });

  const rows = monthRows(month);
  const unitRows: ShortTermUnitRow[] = rows.map(({ u, shared }) => ({
    assetId: u.assetId,
    assetCode: u.asset.code,
    assetName: u.asset.name,
    unitId: u.id,
    unitCode: u.code,
    share: lens.share(u.assetId),
    figures: shared,
  }));

  // Platform shares: each unit's platform amounts split by its share.
  const platforms = new Map<string, { platform: string; nights: number; gross: number }>();
  for (const { u } of rows) {
    for (const p of byPlatform(staysOf.get(u.id) ?? [], month)) {
      const row = platforms.get(p.platform) ?? { platform: p.platform, nights: 0, gross: 0 };
      row.nights += p.nights;
      row.gross += lens.part(u.assetId, p.gross);
      platforms.set(p.platform, row);
    }
  }
  const total = addUpShared(rows);
  const platformRows = [...platforms.values()]
    .sort((a, b) => b.gross - a.gross || a.platform.localeCompare(b.platform))
    .map((p) => ({ ...p, share: total.gross > 0 ? p.gross / total.gross : null }));

  const trend = monthsBetween(first, month).map((m) => ({
    month: m,
    figures: addUpShared(monthRows(m)),
  }));

  const earliest = own.reduce<DateText | null>((min, p) => {
    const d = fromDbDate(p.startDate);
    return min === null || d < min ? d : min;
  }, null);
  const current = monthOf(today);
  const pickerStart = monthsBack(current, PICKER_MONTHS);
  const start = earliest && monthOf(earliest) > pickerStart ? monthOf(earliest) : pickerStart;
  const months = monthsBetween(start <= month ? start : month, current).reverse();

  return {
    month,
    months,
    hasUnits: unitIds.length > 0,
    units: unitRows,
    total,
    platforms: platformRows,
    trend,
  };
}
