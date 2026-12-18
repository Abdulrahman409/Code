import type { AssetMonthFigures } from "./service";

/**
 * Sums for the trends page (after-pilot item 10): one month's frozen rows,
 * added up for whatever properties the filters leave. Pure, so the rules
 * can be checked by hand in tests/unit/trends.test.ts.
 */

/** The figures the page compares across months. Money in halalas. */
export type MonthTotals = {
  properties: number;
  rentDue: number;
  rentCollected: number;
  /** Collected as a share of due, 0 to 100; null when nothing was due. */
  collectionRate: number | null;
  unitCount: number;
  letUnitCount: number;
  /** Let units as a share of all units, 0 to 100; null when there are no units. */
  occupancy: number | null;
  arrearsUpTo90: number;
  arrearsUpTo365: number;
  arrearsOver365: number;
  arrears: number;
  whiteLandFee: number;
  vacantFee: number;
  /** Arrears plus the white land fee plus the vacant property fee. */
  valueAtRisk: number;
  incomeInMonth: number;
  expensesInMonth: number;
  netInMonth: number;
  /** Net income over the twelve months to the month end, properties with a value only. */
  netIncome12Valued: number;
  marketValue: number;
  /** netIncome12Valued over marketValue, in percent; null when no property has a value. */
  yieldOnValue: number | null;
};

/** The parts of a frozen row the sums need. */
export type MonthRow = Omit<
  AssetMonthFigures,
  "assetType" | "city" | "district" | "ownerId" | "agentId"
>;

const share = (part: number, whole: number) => (whole === 0 ? null : (part / whole) * 100);

export function sumMonth(rows: MonthRow[]): MonthTotals {
  const t = {
    rentDue: 0,
    rentCollected: 0,
    unitCount: 0,
    letUnitCount: 0,
    arrearsUpTo90: 0,
    arrearsUpTo365: 0,
    arrearsOver365: 0,
    whiteLandFee: 0,
    vacantFee: 0,
    incomeInMonth: 0,
    expensesInMonth: 0,
    netIncome12Valued: 0,
    marketValue: 0,
  };
  for (const r of rows) {
    t.rentDue += r.rentDue;
    t.rentCollected += r.rentCollected;
    t.unitCount += r.unitCount;
    t.letUnitCount += r.letUnitCount;
    t.arrearsUpTo90 += r.arrearsUpTo90;
    t.arrearsUpTo365 += r.arrearsUpTo365;
    t.arrearsOver365 += r.arrearsOver365;
    t.whiteLandFee += r.whiteLandFee;
    t.vacantFee += r.vacantFee;
    t.incomeInMonth += r.incomeInMonth;
    t.expensesInMonth += r.expensesInMonth;
    // The yield counts only properties with a market value, as on the net income page.
    if (r.marketValue !== null && r.marketValue > 0) {
      t.netIncome12Valued += r.netIncome12;
      t.marketValue += r.marketValue;
    }
  }
  const arrears = t.arrearsUpTo90 + t.arrearsUpTo365 + t.arrearsOver365;
  return {
    ...t,
    properties: rows.length,
    collectionRate: share(t.rentCollected, t.rentDue),
    occupancy: share(t.letUnitCount, t.unitCount),
    arrears,
    valueAtRisk: arrears + t.whiteLandFee + t.vacantFee,
    netInMonth: t.incomeInMonth - t.expensesInMonth,
    yieldOnValue: share(t.netIncome12Valued, t.marketValue),
  };
}

/**
 * The figures compared when asking "would the records today give a different
 * month?". Market value and purchase price are left out: they are today's
 * estimate, not a record of the month.
 */
const COMPARED = [
  "rentDue",
  "rentCollected",
  "unitCount",
  "letUnitCount",
  "arrearsUpTo90",
  "arrearsUpTo365",
  "arrearsOver365",
  "whiteLandFee",
  "vacantFee",
  "incomeInMonth",
  "expensesInMonth",
  "netIncome12",
] as const satisfies readonly (keyof MonthRow)[];

/**
 * Properties whose frozen figures differ from the same month worked out from
 * today's records. Only properties in the frozen month are checked; one that
 * is no longer approved has nothing to compare and is left out.
 */
export function changedProperties(
  frozen: (MonthRow & { assetId: string })[],
  now: (MonthRow & { assetId: string })[],
): Set<string> {
  const current = new Map(now.map((r) => [r.assetId, r]));
  const changed = new Set<string>();
  for (const f of frozen) {
    const c = current.get(f.assetId);
    if (c && COMPARED.some((k) => f[k] !== c[k])) changed.add(f.assetId);
  }
  return changed;
}
