import { toHalalas } from "@/lib/leases/money";

/**
 * Maintenance rules (after-pilot item 1, decided 17 December 2026).
 *
 * One request has one work order. Its steps:
 *   received -> accepted -> (waiting approval, only above the limit) -> sent
 *   to contractor -> visited -> done; or cancelled with a reason from any
 *   step before done.
 * A staff request starts accepted; a tenant request starts received and
 * waits until staff accept it.
 */

export const MAINTENANCE_STATUSES = [
  "RECEIVED",
  "ACCEPTED",
  "WAITING_APPROVAL",
  "SENT",
  "VISITED",
  "DONE",
  "CANCELLED",
] as const;
export type MaintenanceStatusName = (typeof MAINTENANCE_STATUSES)[number];

export const OPEN_STATUSES: readonly MaintenanceStatusName[] = [
  "RECEIVED",
  "ACCEPTED",
  "WAITING_APPROVAL",
  "SENT",
  "VISITED",
];

/** The steps that may follow each step. Done and cancelled are final. */
const NEXT: Record<MaintenanceStatusName, readonly MaintenanceStatusName[]> = {
  RECEIVED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["WAITING_APPROVAL", "SENT", "CANCELLED"],
  WAITING_APPROVAL: ["SENT", "CANCELLED"],
  SENT: ["VISITED", "CANCELLED"],
  VISITED: ["DONE", "CANCELLED"],
  DONE: [],
  CANCELLED: [],
};

export function mayMove(from: MaintenanceStatusName, to: MaintenanceStatusName): boolean {
  return NEXT[from].includes(to);
}

export function isOpen(status: MaintenanceStatusName): boolean {
  return OPEN_STATUSES.includes(status);
}

/**
 * Whether a work order waits for the portfolio manager. Above the limit it
 * waits; at or below it goes straight to the contractor. While the company
 * has not set a limit, every work order waits: the safe choice.
 */
export function needsApproval(estimatedCost: string, limit: string | null): boolean {
  if (limit === null) return true;
  return toHalalas(estimatedCost) > toHalalas(limit);
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * Late when the visit came after the promised response time, counted from
 * "sent to contractor". Before the visit, late once the time has passed.
 * Null when no response time was agreed or the order was never sent.
 */
export function isLate(
  order: { sentAt: Date | null; visitedAt: Date | null; responseHours: number | null },
  now: Date,
): boolean | null {
  if (!order.sentAt || order.responseHours === null) return null;
  const end = order.visitedAt ?? now;
  return end.getTime() - order.sentAt.getTime() > order.responseHours * HOUR_MS;
}

/** When the visit is due: sent time plus the promised hours. */
export function visitDue(sentAt: Date, responseHours: number): Date {
  return new Date(sentAt.getTime() + responseHours * HOUR_MS);
}

/**
 * Over price when the final cost is above the contractor's agreed price for
 * the job type. Null when there is no agreed price or no final cost yet.
 */
export function isOverPrice(finalCost: string | null, agreedPrice: string | null): boolean | null {
  if (finalCost === null || agreedPrice === null) return null;
  return toHalalas(finalCost) > toHalalas(agreedPrice);
}
