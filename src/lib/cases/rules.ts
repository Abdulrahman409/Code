import { daysOverdue, outstanding, type PaymentLine } from "@/lib/leases/arrears";
import { addDays, type DateText } from "@/lib/leases/dates";

/**
 * When a lease needs an arrears case (after-pilot item 3, decided 17 December 2026).
 *
 * - A case opens by itself once the lease's oldest unpaid instalment is at
 *   least `thresholdDays` days late. The threshold is a company setting; while
 *   it is not set, no case opens by itself.
 * - A lease has at most one open case.
 * - After a case is closed, the arrears it covered do not open another case.
 *   A new automatic case needs an instalment that fell due after the day the
 *   last case closed (working rule, 17 December 2026).
 * - The day an automatic case opened is the day the threshold was passed:
 *   the oldest such instalment's due date plus the threshold.
 */

export type LeaseCaseState = {
  /** True when the lease already has an open case. */
  hasOpenCase: boolean;
  /** The day the most recent case on the lease was closed, if any. */
  lastClosedOn: DateText | null;
};

export type AutomaticCase = {
  openedOn: DateText;
  /** The oldest unpaid instalment that counts, and how late it is today. */
  oldestDueDate: DateText;
  daysLate: number;
};

export function automaticCase(
  lines: PaymentLine[],
  state: LeaseCaseState,
  thresholdDays: number | null,
  today: DateText,
): AutomaticCase | null {
  if (thresholdDays === null || state.hasOpenCase) return null;
  const counted = lines
    .filter((p) => outstanding(p) > 0 && p.dueDate < today)
    .filter((p) => state.lastClosedOn === null || p.dueDate > state.lastClosedOn)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const oldest = counted[0];
  if (!oldest) return null;
  const daysLate = daysOverdue(oldest, today);
  if (daysLate < thresholdDays) return null;
  return {
    openedOn: addDays(oldest.dueDate, thresholdDays),
    oldestDueDate: oldest.dueDate,
    daysLate,
  };
}

/** A case can be opened by hand on a lease with rent overdue and no open case. */
export function mayOpenByHand(lines: PaymentLine[], state: LeaseCaseState, today: DateText) {
  if (state.hasOpenCase) return false;
  return lines.some((p) => outstanding(p) > 0 && p.dueDate < today);
}
