import type { Prisma } from "@/generated/prisma/client";
import { AccessDeniedError, InputError } from "@/lib/authz/types";
import type { Role } from "@/generated/prisma/enums";
import type { ScopedDb } from "@/lib/db/scoped";
import { statusAfterChange } from "@/lib/review/status";
import { shortTermClashes } from "@/lib/shortterm/service";
import { overlaps } from "./arrears";
import { fromDbDate, toDbDate, type DateText } from "./dates";
import { fromHalalas, toHalalas } from "./money";
import { buildSchedule, type ScheduledPayment } from "./schedule";
import type { CollectionInput, LeaseInput } from "./schemas";

/**
 * Saving leases and recording collections, with the rules decided on
 * 15 December 2026 (docs/PROGRESS.md, "Phase 4 decisions"):
 *
 * - One lease per unit at a time: leases on a unit may not overlap.
 * - Before any collection a lease can be changed freely; its payment
 *   schedule is rebuilt.
 * - After a collection the rent, start date and frequency are locked. The
 *   tenant name and Ejar number can be corrected, and the end date can be
 *   brought forward: later payments are dropped and the last is shortened.
 * - Saving a lease sends the asset back to draft (a correction during review
 *   keeps it waiting for review). A collection does not change the status.
 *
 * All reads and writes go through the scoped client. A unit, lease or payment
 * outside the user's scope is refused as an access attempt, which the action
 * guard records in the audit log.
 */

function paymentRows(leaseId: string, schedule: ScheduledPayment[]) {
  return schedule.map(
    (p) =>
      ({
        leaseId,
        dueDate: toDbDate(p.dueDate),
        amountDue: fromHalalas(p.amountDue),
      }) as Prisma.PaymentUncheckedCreateInput,
  );
}

export async function saveLease(db: ScopedDb, user: { role: Role }, input: LeaseInput) {
  const unit = await db.unit.findFirst({
    where: { id: input.unitId, assetId: input.assetId },
    select: { id: true, assetId: true },
  });
  if (!unit) throw new AccessDeniedError("Unit not found or not permitted");

  const others = await db.lease.findMany({
    where: { unitId: unit.id, ...(input.leaseId ? { id: { not: input.leaseId } } : {}) },
    select: { startDate: true, endDate: true },
  });
  const term = { startDate: input.startDate, endDate: input.endDate };
  const clash = others.some((o) =>
    overlaps(term, { startDate: fromDbDate(o.startDate), endDate: fromDbDate(o.endDate) }),
  );
  if (clash) throw new InputError({ startDate: "leaseOverlap" });
  // A unit let by the night has no lease over the same days (item 11).
  if (await shortTermClashes(db, unit.id, input.startDate, input.endDate)) {
    throw new InputError({ startDate: "shortTermOverlap" });
  }

  const schedule = buildSchedule(
    input.startDate,
    input.endDate,
    toHalalas(input.annualRent as string),
    input.paymentFrequency,
  );
  const fields = {
    tenantName: input.tenantName,
    startDate: toDbDate(input.startDate),
    endDate: toDbDate(input.endDate),
    annualRent: input.annualRent as string,
    paymentFrequency: input.paymentFrequency,
    ejarContractNumber: input.ejarContractNumber,
  };

  let leaseId: string;
  if (!input.leaseId) {
    const lease = await db.lease.create({
      data: { ...fields, unitId: unit.id } as Prisma.LeaseUncheckedCreateInput,
    });
    leaseId = lease.id;
    await db.payment.createMany({ data: paymentRows(leaseId, schedule) });
  } else {
    const existing = await db.lease.findFirst({ where: { id: input.leaseId, unitId: unit.id } });
    if (!existing) throw new AccessDeniedError("Lease not found or not permitted");
    leaseId = existing.id;
    const payments = await db.payment.findMany({
      where: { leaseId },
      orderBy: { dueDate: "asc" },
    });
    const collected = payments.some((p) => toHalalas(p.amountCollected) > 0);

    if (!collected) {
      await db.lease.update({ where: { id: leaseId }, data: fields });
      await db.payment.deleteMany({ where: { leaseId } });
      await db.payment.createMany({ data: paymentRows(leaseId, schedule) });
    } else {
      await shortenAfterCollection(db, input, existing, payments, schedule);
      await db.lease.update({
        where: { id: leaseId },
        data: {
          tenantName: fields.tenantName,
          ejarContractNumber: fields.ejarContractNumber,
          endDate: fields.endDate,
        },
      });
    }
  }

  const asset = await db.asset.findFirst({
    where: { id: unit.assetId },
    select: { reviewStatus: true },
  });
  const status = statusAfterChange(user, asset!.reviewStatus);
  if (Object.keys(status).length > 0) {
    await db.asset.update({ where: { id: unit.assetId }, data: status });
  }
  return { assetId: unit.assetId, unitId: unit.id, leaseId };
}

type LeaseRow = NonNullable<Awaited<ReturnType<ScopedDb["lease"]["findFirst"]>>>;
type PaymentRow = Awaited<ReturnType<ScopedDb["payment"]["findMany"]>>[number];

/** The changes still allowed once rent has been collected on a lease. */
async function shortenAfterCollection(
  db: ScopedDb,
  input: LeaseInput,
  existing: LeaseRow,
  payments: PaymentRow[],
  schedule: ScheduledPayment[],
) {
  const locked: Record<string, string> = {};
  if (toHalalas(existing.annualRent) !== toHalalas(input.annualRent as string))
    locked.annualRent = "lockedAfterCollection";
  if (fromDbDate(existing.startDate) !== input.startDate)
    locked.startDate = "lockedAfterCollection";
  if (existing.paymentFrequency !== input.paymentFrequency)
    locked.paymentFrequency = "lockedAfterCollection";
  if (input.endDate > fromDbDate(existing.endDate)) locked.endDate = "endOnlyEarlier";
  if (Object.keys(locked).length > 0) throw new InputError(locked);

  // Same start and frequency, so the due dates line up with the old ones.
  const byDate = new Map<DateText, ScheduledPayment>(schedule.map((s) => [s.dueDate, s]));
  const drop: string[] = [];
  const change: { id: string; amountDue: string }[] = [];
  for (const p of payments) {
    const next = byDate.get(fromDbDate(p.dueDate));
    const collected = toHalalas(p.amountCollected);
    if (!next) {
      if (collected > 0) throw new InputError({ endDate: "beforeCollectedPayment" });
      drop.push(p.id);
    } else if (next.amountDue !== toHalalas(p.amountDue)) {
      if (collected > next.amountDue) throw new InputError({ endDate: "beforeCollectedPayment" });
      change.push({ id: p.id, amountDue: fromHalalas(next.amountDue) });
    }
  }
  if (drop.length > 0) await db.payment.deleteMany({ where: { id: { in: drop } } });
  for (const c of change) {
    await db.payment.update({ where: { id: c.id }, data: { amountDue: c.amountDue } });
  }
}

/**
 * Adds a collection to a payment. Parts add up and never exceed the amount
 * due; the collection date is the date of the latest part.
 */
export async function recordCollection(db: ScopedDb, input: CollectionInput, today: DateText) {
  const payment = await db.payment.findFirst({ where: { id: input.paymentId } });
  if (!payment) throw new AccessDeniedError("Payment not found or not permitted");
  if (input.collectionDate > today) throw new InputError({ collectionDate: "futureDate" });

  const due = toHalalas(payment.amountDue);
  const before = toHalalas(payment.amountCollected);
  const after = before + toHalalas(input.amount as string);
  if (after > due) throw new InputError({ amount: "moreThanDue" });

  const latest =
    payment.collectionDate && fromDbDate(payment.collectionDate) > input.collectionDate
      ? payment.collectionDate
      : toDbDate(input.collectionDate);

  // Only applies if nobody recorded a collection on this payment meanwhile.
  const { count } = await db.payment.updateMany({
    where: { id: payment.id, amountCollected: payment.amountCollected },
    data: { amountCollected: fromHalalas(after), collectionDate: latest },
  });
  if (count === 0) throw new InputError({ _form: "changedMeanwhile" });

  const lease = await db.lease.findFirst({
    where: { id: payment.leaseId },
    select: { id: true, unitId: true },
  });
  const unit = lease
    ? await db.unit.findFirst({ where: { id: lease.unitId }, select: { assetId: true } })
    : null;
  return { leaseId: payment.leaseId, unitId: lease?.unitId, assetId: unit?.assetId };
}
