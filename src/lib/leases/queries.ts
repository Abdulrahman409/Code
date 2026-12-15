import type { ScopedDb } from "@/lib/db/scoped";
import {
  ageArrears,
  expiryState,
  outstanding,
  unitOccupancy,
  type Occupancy,
  type PaymentLine,
} from "./arrears";
import { fromDbDate, type DateText } from "./dates";
import { toHalalas } from "./money";

/**
 * Lease figures for the screens, worked out when the page is read so they
 * are never stale. Money is in halalas, dates are "yyyy-mm-dd" text.
 */

type PaymentRow = {
  id: string;
  leaseId: string;
  dueDate: Date;
  amountDue: { toString(): string };
  amountCollected: { toString(): string };
  collectionDate: Date | null;
};

export function toLine(p: PaymentRow) {
  return {
    id: p.id,
    dueDate: fromDbDate(p.dueDate),
    amountDue: toHalalas(p.amountDue),
    amountCollected: toHalalas(p.amountCollected),
    collectionDate: p.collectionDate ? fromDbDate(p.collectionDate) : null,
  };
}

export type ScheduleLine = ReturnType<typeof toLine>;

/** Every lease on the unit, newest first, with its schedule, arrears and alert. */
export async function unitLeases(db: ScopedDb, unitId: string, today: DateText) {
  const leases = await db.lease.findMany({
    where: { unitId },
    orderBy: { startDate: "desc" },
  });
  const payments = await db.payment.findMany({
    where: { leaseId: { in: leases.map((l) => l.id) } },
    orderBy: { dueDate: "asc" },
  });
  return leases.map((l) => {
    const startDate = fromDbDate(l.startDate);
    const endDate = fromDbDate(l.endDate);
    const lines = payments.filter((p) => p.leaseId === l.id).map(toLine);
    const later = leases.some((o) => o.id !== l.id && fromDbDate(o.startDate) > endDate);
    return {
      id: l.id,
      tenantName: l.tenantName,
      startDate,
      endDate,
      annualRent: toHalalas(l.annualRent),
      paymentFrequency: l.paymentFrequency,
      ejarContractNumber: l.ejarContractNumber,
      lines,
      termRent: lines.reduce((s, p) => s + p.amountDue, 0),
      collected: lines.reduce((s, p) => s + p.amountCollected, 0),
      anyCollected: lines.some((p) => p.amountCollected > 0),
      ageing: ageArrears(lines, today),
      expiry: expiryState({ startDate, endDate }, later, today),
    };
  });
}

export type LeaseView = Awaited<ReturnType<typeof unitLeases>>[number];

/** Per payment: what is still owed and how many days it is overdue. */
export function lineStatus(line: PaymentLine, today: DateText) {
  const owed = outstanding(line);
  const days = Math.round((Date.parse(today) - Date.parse(line.dueDate)) / 86_400_000);
  return { owed, daysOverdue: owed > 0 && days > 0 ? days : 0 };
}

/** Occupancy of each unit, worked out from its leases (decided 15 December 2026). */
export async function occupancyByUnit(
  db: ScopedDb,
  units: { id: string; occupancy: "OCCUPIED" | "VACANT"; vacancyStartDate: Date | null }[],
  today: DateText,
): Promise<Map<string, Occupancy>> {
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { unitId: true, startDate: true, endDate: true },
  });
  return new Map(
    units.map((u) => [
      u.id,
      unitOccupancy(
        leases
          .filter((l) => l.unitId === u.id)
          .map((l) => ({ startDate: fromDbDate(l.startDate), endDate: fromDbDate(l.endDate) })),
        {
          occupancy: u.occupancy,
          vacancyStartDate: u.vacancyStartDate ? fromDbDate(u.vacancyStartDate) : null,
        },
        today,
      ),
    ]),
  );
}
