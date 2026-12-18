import { addDays, addMonths, type DateText } from "@/lib/leases/dates";

/**
 * Which months to freeze (after-pilot item 10, decided 18 December 2026).
 *
 * - A month is frozen once, after it ends, and never changes.
 * - On installation (no frozen month yet) the twelve complete months before
 *   today's month are rebuilt from the records and labelled rebuilt.
 * - Afterwards each month that ended since the latest frozen one is frozen.
 *   Only the month just ended counts as frozen on time; an older one (nobody
 *   opened the app for a whole month) is labelled rebuilt.
 */

export const REBUILD_MONTHS = 12;

/** First day of the month `day` falls in. */
export function monthStart(day: DateText): DateText {
  return `${day.slice(0, 7)}-01`;
}

/** Last day of the month that starts on `start`. */
export function monthEnd(start: DateText): DateText {
  return addDays(addMonths(start, 1), -1);
}

export type MonthToFreeze = { month: DateText; rebuilt: boolean };

/** Months to freeze now, oldest first. `frozen` holds first days of months. */
export function monthsToFreeze(frozen: DateText[], today: DateText): MonthToFreeze[] {
  const current = monthStart(today);
  const justEnded = addMonths(current, -1);
  const latest = frozen.length ? frozen.reduce((a, b) => (a > b ? a : b)) : null;
  const first = latest ? addMonths(latest, 1) : addMonths(current, -REBUILD_MONTHS);
  const out: MonthToFreeze[] = [];
  for (let m = first; m < current; m = addMonths(m, 1)) {
    out.push({ month: m, rebuilt: latest === null || m !== justEnded });
  }
  return out;
}
