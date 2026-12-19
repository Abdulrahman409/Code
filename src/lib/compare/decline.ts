import type { DeclineKey } from "@/generated/prisma/client";

/**
 * The decline rule (after-pilot item 6, decided 19 December 2026). A
 * property's latest frozen month is compared with the average of the three
 * months before it. Pure, so it can be checked by hand in
 * tests/unit/decline.test.ts.
 *
 * - Collection rate: at least N points below the average.
 * - Occupancy: at least N points below the average.
 * - Arrears: at least N percent above the average AND at least SAR M more.
 * - Net income over twelve months: at least N percent below the average,
 *   only when the average is above zero.
 *
 * The yield has no alert of its own. A threshold with no value in force
 * raises no alert for its figure. The property must be in all three months
 * before; a property with a shorter history raises nothing yet. A rate is
 * averaged over the months that have one (a month with nothing due has no
 * collection rate), and the latest month must have one too.
 */

/** One property in one frozen month. Money in halalas. */
export type PropertyMonth = {
  rentDue: number;
  rentCollected: number;
  unitCount: number;
  letUnitCount: number;
  /** All arrears bands added up. */
  arrears: number;
  netIncome12: number;
};

export type DeclineFigure = "collectionRate" | "occupancy" | "arrears" | "netIncome12";

/** One alert: the figure, its latest value and the average it fell from. Rates in percent, money in halalas. */
export type Decline = { figure: DeclineFigure; latest: number; average: number };

export type Thresholds = Partial<Record<DeclineKey, number>>;

/** How many months before the latest the average covers. */
export const WINDOW = 3;

const rate = (part: number, whole: number) => (whole === 0 ? null : (part / whole) * 100);

function averageOf(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length === 0 ? null : present.reduce((a, b) => a + b, 0) / present.length;
}

/** Small allowance so a drop of exactly N points is not lost to rounding. */
const EPS = 1e-9;

export function declines(latest: PropertyMonth, before: PropertyMonth[], t: Thresholds): Decline[] {
  if (before.length < WINDOW) return [];
  const window = before.slice(-WINDOW);
  const out: Decline[] = [];

  const pointsDrop = (
    figure: DeclineFigure,
    key: DeclineKey,
    of: (m: PropertyMonth) => number | null,
  ) => {
    const points = t[key];
    const now = of(latest);
    const avg = averageOf(window.map(of));
    if (points === undefined || now === null || avg === null) return;
    if (avg - now >= points - EPS) out.push({ figure, latest: now, average: avg });
  };
  pointsDrop("collectionRate", "COLLECTION_RATE_POINTS", (m) => rate(m.rentCollected, m.rentDue));
  pointsDrop("occupancy", "OCCUPANCY_POINTS", (m) => rate(m.letUnitCount, m.unitCount));

  const risePct = t.ARREARS_RISE_PERCENT;
  const minSar = t.ARREARS_RISE_MIN_SAR;
  if (risePct !== undefined && minSar !== undefined) {
    const sum = window.reduce((a, m) => a + m.arrears, 0);
    const avg = sum / WINDOW;
    // latest >= avg * (1 + p/100), kept in whole numbers: latest*n*100 >= sum*(100+p).
    const risen = latest.arrears * WINDOW * 100 >= sum * (100 + risePct) - EPS;
    const more = latest.arrears * WINDOW - sum >= minSar * 100 * WINDOW;
    if (risen && more) out.push({ figure: "arrears", latest: latest.arrears, average: avg });
  }

  const dropPct = t.NET_INCOME_DROP_PERCENT;
  if (dropPct !== undefined) {
    const sum = window.reduce((a, m) => a + m.netIncome12, 0);
    if (sum > 0 && latest.netIncome12 * WINDOW * 100 <= sum * (100 - dropPct) + EPS) {
      out.push({ figure: "netIncome12", latest: latest.netIncome12, average: sum / WINDOW });
    }
  }
  return out;
}
