import { addDays, addMonths, daysBetween, parseDate, type DateText } from "./dates";

// BigInt constants (the build target predates BigInt literals).
const B0 = BigInt(0);
const B1 = BigInt(1);
const B2 = BigInt(2);
const B12 = BigInt(12);

/**
 * A lease's payment schedule (decided 15 December 2026).
 *
 * - The annual rent is split into equal payments per period: 12 monthly,
 *   4 quarterly, 2 half-yearly or 1 annual.
 * - Each payment is due on the first day of its period, counted from the
 *   lease start date (rent in advance).
 * - The end date is the lease's last day.
 * - When the term does not divide evenly, the last payment is smaller, in
 *   proportion to the time it covers: whole months count as months, extra
 *   days as a share of that month's days.
 * - Payments are rounded to the halala; leftover halalas go on the last
 *   payment, so the payments add up exactly to the rent for the whole term.
 */

export const PERIOD_MONTHS = {
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMI_ANNUAL: 6,
  ANNUAL: 12,
} as const;

export type Frequency = keyof typeof PERIOD_MONTHS;

export type ScheduledPayment = {
  dueDate: DateText;
  /** First day after the period this payment covers. */
  periodEnd: DateText;
  amountDue: number; // halalas
};

/** A share of the annual rent as an exact fraction: num / den. */
type Fraction = { num: bigint; den: bigint };

function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a < B0 ? -a : a;
}

function add(a: Fraction, b: Fraction): Fraction {
  const num = a.num * b.den + b.num * a.den;
  const den = a.den * b.den;
  const g = gcd(num, den) || B1;
  return { num: num / g, den: den / g };
}

/** Rounds a fraction of halalas to the nearest halala (halves up). */
function round(f: Fraction): number {
  return Number((B2 * f.num + f.den) / (B2 * f.den));
}

/**
 * The time from `from` up to (not including) `to`, in months: whole months,
 * then the extra days as a share of the next month's length.
 */
function monthsBetween(from: DateText, to: DateText): Fraction {
  let whole = 0;
  while (parseDate(addMonths(from, whole + 1)) <= parseDate(to)) whole++;
  const monthStart = addMonths(from, whole);
  const extraDays = daysBetween(monthStart, to);
  const monthLength = daysBetween(monthStart, addMonths(from, whole + 1));
  return { num: BigInt(whole * monthLength + extraDays), den: BigInt(monthLength) };
}

export class ScheduleError extends Error {}

export function buildSchedule(
  startDate: DateText,
  endDate: DateText,
  annualRent: number, // halalas
  frequency: Frequency,
): ScheduledPayment[] {
  if (parseDate(endDate) < parseDate(startDate)) {
    throw new ScheduleError("The end date is before the start date");
  }
  if (!Number.isInteger(annualRent) || annualRent < 0) {
    throw new ScheduleError("The annual rent must be whole halalas, zero or more");
  }
  const months = PERIOD_MONTHS[frequency];
  const stop = addDays(endDate, 1);

  const periods: { start: DateText; end: DateText; share: Fraction }[] = [];
  for (let k = 0; ; k++) {
    const start = addMonths(startDate, k * months);
    if (parseDate(start) >= parseDate(stop)) break;
    const fullEnd = addMonths(startDate, (k + 1) * months);
    const end = parseDate(fullEnd) <= parseDate(stop) ? fullEnd : stop;
    // Rent for this period = annual rent x (months covered / 12).
    const covered = end === fullEnd ? { num: BigInt(months), den: B1 } : monthsBetween(start, end);
    periods.push({
      start,
      end,
      share: { num: BigInt(annualRent) * covered.num, den: B12 * covered.den },
    });
  }

  const total = round(periods.reduce((sum, p) => add(sum, p.share), { num: B0, den: B1 }));
  const amounts = periods.map((p) => round(p.share));
  // Leftover halalas from rounding go on the last payment.
  const allButLast = amounts.slice(0, -1).reduce((a, b) => a + b, 0);
  amounts[amounts.length - 1] = total - allButLast;

  return periods.map((p, i) => ({ dueDate: p.start, periodEnd: p.end, amountDue: amounts[i] }));
}

/** The rent for the whole term, in halalas. */
export function termRent(schedule: ScheduledPayment[]): number {
  return schedule.reduce((sum, p) => sum + p.amountDue, 0);
}
