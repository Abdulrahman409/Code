/**
 * Short-term rental figures (after-pilot item 11, rules agreed 19 December
 * 2026). Pure, so every figure can be checked by hand in
 * tests/unit/shortterm.test.ts. Money in halalas, dates as "yyyy-mm-dd" text.
 *
 * - A booking's nights are the days from check-in up to the day before
 *   check-out. A booking that crosses a month end is split by nights, and its
 *   amount and commission are shared by nights, rounded so the parts add up
 *   to the whole to the halala.
 * - A cancelled booking counts no nights. Any amount still paid counts as
 *   revenue in its check-in month.
 * - Available nights are every night while the unit is short-term: from a
 *   period's start date up to the day before its end date (or open-ended).
 * - Occupancy is booked nights over available nights; the average nightly
 *   rate is revenue over booked nights; revenue per available night is
 *   revenue over available nights. Each is empty when its divisor is zero.
 * - Net after commission is revenue less commission; net income also takes
 *   off the unit's expenses for the month.
 */

import { addDays, daysBetween, parseDate, type DateText } from "@/lib/leases/dates";

/** "yyyy-mm". */
export type MonthText = string;

export type Period = {
  startDate: DateText;
  /** First day no longer short-term; null while it still is. */
  endDate: DateText | null;
};

export type StayBooking = {
  platform: string;
  checkIn: DateText;
  /** The day the guest leaves. */
  checkOut: DateText;
  gross: number;
  commission: number;
  cancelled: boolean;
};

export type MonthShare = { month: MonthText; nights: number; gross: number; commission: number };

export type MonthTotals = {
  bookedNights: number;
  availableNights: number;
  gross: number;
  commission: number;
  expenses: number;
};

export type MonthFigures = MonthTotals & {
  /** Fraction from 0 to 1; null when no night was available. */
  occupancy: number | null;
  /** Average nightly rate; null when no night was booked. */
  averageRate: number | null;
  /** Revenue per available night; null when no night was available. */
  revenuePerNight: number | null;
  netAfterCommission: number;
  netIncome: number;
};

export function monthOf(date: DateText): MonthText {
  return date.slice(0, 7);
}

/** First day of the month and first day of the next month. */
export function monthBounds(month: MonthText): { first: DateText; next: DateText } {
  const [y, m] = month.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  return { first: `${month}-01`, next };
}

/** Nights d with from <= d < to that fall in [first, next). */
function nightsWithin(from: DateText, to: DateText, first: DateText, next: DateText): number {
  const start = parseDate(from) > parseDate(first) ? from : first;
  const end = parseDate(to) < parseDate(next) ? to : next;
  return Math.max(0, daysBetween(start, end));
}

/** Every month from the first to the last, inclusive. */
export function monthsBetween(first: MonthText, last: MonthText): MonthText[] {
  const out: MonthText[] = [];
  let m = first;
  while (m <= last) {
    out.push(m);
    m = monthOf(monthBounds(m).next);
  }
  return out;
}

/** Nights the unit was short-term in the month. */
export function availableNights(periods: Period[], month: MonthText): number {
  const { first, next } = monthBounds(month);
  return periods.reduce(
    (sum, p) => sum + nightsWithin(p.startDate, p.endDate ?? next, first, next),
    0,
  );
}

/** Shares a total by weights so the parts add up to it exactly. */
function shareBy(total: number, weights: number[]): number[] {
  const whole = weights.reduce((a, b) => a + b, 0);
  let before = 0;
  let cum = 0;
  return weights.map((w) => {
    cum += w;
    const upTo = Math.round((total * cum) / whole);
    const part = upTo - before;
    before = upTo;
    return part;
  });
}

/** A booking's nights, amount and commission month by month. */
export function bookingShares(b: StayBooking): MonthShare[] {
  if (b.cancelled) {
    return [{ month: monthOf(b.checkIn), nights: 0, gross: b.gross, commission: b.commission }];
  }
  const lastNight = addDays(b.checkOut, -1);
  const months = monthsBetween(monthOf(b.checkIn), monthOf(lastNight));
  const nights = months.map((m) => {
    const { first, next } = monthBounds(m);
    return nightsWithin(b.checkIn, b.checkOut, first, next);
  });
  const gross = shareBy(b.gross, nights);
  const commission = shareBy(b.commission, nights);
  return months.map((month, i) => ({
    month,
    nights: nights[i],
    gross: gross[i],
    commission: commission[i],
  }));
}

/** Booked nights, revenue and commission in one month, from every booking. */
export function bookedIn(bookings: StayBooking[], month: MonthText) {
  let nights = 0;
  let gross = 0;
  let commission = 0;
  for (const b of bookings) {
    for (const s of bookingShares(b)) {
      if (s.month !== month) continue;
      nights += s.nights;
      gross += s.gross;
      commission += s.commission;
    }
  }
  return { nights, gross, commission };
}

/** The measures from totals: one unit, or several added up. */
export function figures(t: MonthTotals): MonthFigures {
  const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
  const perNight = (a: number, b: number) => (b > 0 ? Math.round(a / b) : null);
  const netAfterCommission = t.gross - t.commission;
  return {
    ...t,
    occupancy: ratio(t.bookedNights, t.availableNights),
    averageRate: perNight(t.gross, t.bookedNights),
    revenuePerNight: perNight(t.gross, t.availableNights),
    netAfterCommission,
    netIncome: netAfterCommission - t.expenses,
  };
}

/** One unit's figures for one month. `expenses` is the unit's total for the month. */
export function unitMonth(
  input: { periods: Period[]; bookings: StayBooking[]; expenses: number },
  month: MonthText,
): MonthFigures {
  const booked = bookedIn(input.bookings, month);
  return figures({
    bookedNights: booked.nights,
    availableNights: availableNights(input.periods, month),
    gross: booked.gross,
    commission: booked.commission,
    expenses: input.expenses,
  });
}

/** Several units (or months) added up; the measures are worked out from the sums. */
export function addUp(items: MonthTotals[]): MonthFigures {
  const sum = (k: keyof MonthTotals) => items.reduce((a, i) => a + i[k], 0);
  return figures({
    bookedNights: sum("bookedNights"),
    availableNights: sum("availableNights"),
    gross: sum("gross"),
    commission: sum("commission"),
    expenses: sum("expenses"),
  });
}

/** Revenue and nights per platform in one month, largest revenue first. */
export function byPlatform(bookings: StayBooking[], month: MonthText) {
  const map = new Map<string, { platform: string; nights: number; gross: number }>();
  for (const b of bookings) {
    for (const s of bookingShares(b)) {
      if (s.month !== month) continue;
      const row = map.get(b.platform) ?? { platform: b.platform, nights: 0, gross: 0 };
      row.nights += s.nights;
      row.gross += s.gross;
      map.set(b.platform, row);
    }
  }
  return [...map.values()].sort(
    (a, b) => b.gross - a.gross || a.platform.localeCompare(b.platform),
  );
}

/** Two date ranges [aStart, aEnd) and [bStart, bEnd) share a day; null end = open. */
export function rangesOverlap(
  aStart: DateText,
  aEnd: DateText | null,
  bStart: DateText,
  bEnd: DateText | null,
): boolean {
  const before = (x: DateText, end: DateText | null) =>
    end === null || parseDate(x) < parseDate(end);
  return before(aStart, bEnd) && before(bStart, aEnd);
}

/** The unit is short-term on the day: a period starts on or before it and has not ended. */
export function shortTermOnDay(periods: Period[], day: DateText): boolean {
  return periods.some((p) => rangesOverlap(p.startDate, p.endDate, day, addDays(day, 1)));
}

/**
 * Figures where the money is one owner's share of a co-owned property: the
 * nights and the rates (occupancy, average nightly rate, revenue per
 * available night) stay the property's own, the money is split by `part`,
 * and the net amounts are worked out from the split money.
 */
export function shareFigures(whole: MonthTotals, part: (halalas: number) => number): MonthFigures {
  const f = figures(whole);
  const gross = part(whole.gross);
  const commission = part(whole.commission);
  const expenses = part(whole.expenses);
  return {
    ...f,
    gross,
    commission,
    expenses,
    netAfterCommission: gross - commission,
    netIncome: gross - commission - expenses,
  };
}

/** Totals over units already split by share: rates from the whole sums, money summed. */
export function addUpShared(items: { whole: MonthTotals; shared: MonthFigures }[]): MonthFigures {
  const rates = addUp(items.map((i) => i.whole));
  const sum = (k: "gross" | "commission" | "expenses") =>
    items.reduce((a, i) => a + i.shared[k], 0);
  const gross = sum("gross");
  const commission = sum("commission");
  const expenses = sum("expenses");
  return {
    ...rates,
    gross,
    commission,
    expenses,
    netAfterCommission: gross - commission,
    netIncome: gross - commission - expenses,
  };
}

/**
 * A booking's nights, amount and commission from `first` up to the day before
 * `next`, for periods that are not whole months (the net income page's twelve
 * months). The amount is shared by nights the same way as across month ends,
 * so the parts of any split add up. A cancelled booking counts whole when its
 * check-in falls in the range.
 */
export function bookingWithin(b: StayBooking, first: DateText, next: DateText) {
  const inRange = (d: DateText) => d >= first && d < next;
  if (b.cancelled) {
    return inRange(b.checkIn)
      ? { nights: 0, gross: b.gross, commission: b.commission }
      : { nights: 0, gross: 0, commission: 0 };
  }
  const total = daysBetween(b.checkIn, b.checkOut);
  // Nights before a day, from check-in; the amount up to there, rounded.
  const before = (d: DateText) =>
    Math.min(total, Math.max(0, daysBetween(b.checkIn, d < b.checkIn ? b.checkIn : d)));
  const upTo = (amount: number, d: DateText) => Math.round((amount * before(d)) / total);
  return {
    nights: before(next) - before(first),
    gross: upTo(b.gross, next) - upTo(b.gross, first),
    commission: upTo(b.commission, next) - upTo(b.commission, first),
  };
}
