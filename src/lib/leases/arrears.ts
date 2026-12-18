import { addDays, daysBetween, parseDate, type DateText } from "./dates";

/**
 * Arrears (FR-09): rent that was due and not collected after its due date,
 * aged by how long it has been overdue.
 *
 * - A payment is overdue from the day after its due date.
 * - Days overdue are counted to today in Riyadh.
 * - Buckets: 1 to 90 days, 91 to 365 days, over 365 days. The three always
 *   add up to the total, because each overdue amount goes in exactly one.
 *
 * Only approved assets count in totals; the caller passes only those.
 */

export type PaymentLine = {
  dueDate: DateText;
  amountDue: number; // halalas
  amountCollected: number; // halalas
};

export type Ageing = {
  upTo90: number;
  upTo365: number;
  over365: number;
  total: number;
};

export const EMPTY_AGEING: Ageing = { upTo90: 0, upTo365: 0, over365: 0, total: 0 };

/**
 * What had been collected on a payment by `day`. A payment carries one
 * collection date; when that date is after `day`, nothing had been collected
 * yet. Used for month-end figures (after-pilot item 10). For today it changes
 * nothing, because a collection date cannot be in the future.
 */
export function collectedBy(
  amountCollected: number,
  collectionDate: DateText | null,
  day: DateText,
): number {
  return collectionDate !== null && collectionDate > day ? 0 : amountCollected;
}

/** Amount still owed on one payment (never below zero). */
export function outstanding(p: PaymentLine): number {
  return Math.max(0, p.amountDue - p.amountCollected);
}

/** Days a payment is overdue on `today`; zero or less means not overdue. */
export function daysOverdue(p: PaymentLine, today: DateText): number {
  return daysBetween(p.dueDate, today);
}

export function ageArrears(payments: PaymentLine[], today: DateText): Ageing {
  const result = { ...EMPTY_AGEING };
  for (const p of payments) {
    const owed = outstanding(p);
    const days = daysOverdue(p, today);
    if (owed === 0 || days <= 0) continue;
    if (days <= 90) result.upTo90 += owed;
    else if (days <= 365) result.upTo365 += owed;
    else result.over365 += owed;
    result.total += owed;
  }
  return result;
}

export function addAgeing(a: Ageing, b: Ageing): Ageing {
  return {
    upTo90: a.upTo90 + b.upTo90,
    upTo365: a.upTo365 + b.upTo365,
    over365: a.over365 + b.over365,
    total: a.total + b.total,
  };
}

/** Payments already due (on or before today), used for "no collection recorded". */
export function dueSoFar(payments: PaymentLine[], today: DateText): PaymentLine[] {
  return payments.filter((p) => parseDate(p.dueDate) <= parseDate(today));
}

// ---------------------------------------------------------------------------
// Occupancy and expiry (decided 15 December 2026)
// ---------------------------------------------------------------------------

export type LeaseTerm = { startDate: DateText; endDate: DateText };

export type Occupancy = {
  occupancy: "OCCUPIED" | "VACANT";
  vacancyStartDate: DateText | null;
  /** True when worked out from leases, false when it is the value entered by hand. */
  fromLeases: boolean;
};

/**
 * A unit with a running lease is occupied. When its last lease has ended and
 * none is running, it is vacant from the day after that end date. A unit that
 * never had a lease that started keeps the values entered by hand.
 */
export function unitOccupancy(
  leases: LeaseTerm[],
  manual: { occupancy: "OCCUPIED" | "VACANT"; vacancyStartDate: DateText | null },
  today: DateText,
): Occupancy {
  const t = parseDate(today);
  const started = leases.filter((l) => parseDate(l.startDate) <= t);
  if (started.some((l) => parseDate(l.endDate) >= t)) {
    return { occupancy: "OCCUPIED", vacancyStartDate: null, fromLeases: true };
  }
  if (started.length === 0) return { ...manual, fromLeases: false };
  const lastEnd = started
    .map((l) => l.endDate)
    .sort()
    .at(-1)!;
  return { occupancy: "VACANT", vacancyStartDate: addDays(lastEnd, 1), fromLeases: true };
}

export type ExpiryState = "ended" | "endingSoon" | null;

/**
 * Expiry alert (FR-08): the lease has ended, or ends within 90 days, and no
 * later lease on the same unit follows it (a renewed lease needs no alert).
 */
export function expiryState(
  lease: LeaseTerm,
  laterLeaseExists: boolean,
  today: DateText,
): ExpiryState {
  if (laterLeaseExists) return null;
  const days = daysBetween(today, lease.endDate);
  if (days < 0) return "ended";
  if (days <= 90) return "endingSoon";
  return null;
}

/** True when two terms share at least one day (end dates are inclusive). */
export function overlaps(a: LeaseTerm, b: LeaseTerm): boolean {
  return (
    parseDate(a.startDate) <= parseDate(b.endDate) && parseDate(b.startDate) <= parseDate(a.endDate)
  );
}
