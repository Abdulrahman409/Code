/**
 * Marking a unit short-term and ending it (after-pilot item 11, rules agreed
 * 19 December 2026). Only apartment units and rest houses can be short-term.
 * No lease may overlap a short-term period, either way round; the lease form
 * checks the other direction (src/lib/leases/service.ts).
 */

import { z } from "zod";
import { AccessDeniedError, InputError } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { addDays, fromDbDate, toDbDate, type DateText } from "@/lib/leases/dates";
import { requiredDate } from "@/lib/leases/schemas";
import { rangesOverlap, type Period } from "./calc";

export const SHORT_TERM_TYPES = ["APARTMENT", "WHOLE_PROPERTY"] as const;

export const shortTermSchema = z.object({
  unitId: z.string().min(1),
  /** "start" marks the unit short-term from the date; "end" ends it on the date. */
  change: z.enum(["start", "end"]),
  date: requiredDate,
});
export type ShortTermInput = z.infer<typeof shortTermSchema>;

/** A unit's short-term periods, oldest first. */
export async function unitPeriods(db: ScopedDb, unitId: string): Promise<Period[]> {
  const rows = await db.shortTermPeriod.findMany({
    where: { unitId },
    orderBy: { startDate: "asc" },
    select: { startDate: true, endDate: true },
  });
  return rows.map((p) => ({
    startDate: fromDbDate(p.startDate),
    endDate: p.endDate ? fromDbDate(p.endDate) : null,
  }));
}

/** Does any short-term period of the unit share a day with the lease term (end day included)? */
export async function shortTermClashes(
  db: ScopedDb,
  unitId: string,
  startDate: DateText,
  endDate: DateText,
): Promise<boolean> {
  const periods = await unitPeriods(db, unitId);
  return periods.some((p) => rangesOverlap(startDate, addDays(endDate, 1), p.startDate, p.endDate));
}

export async function changeShortTerm(
  db: ScopedDb,
  user: { userId: string; organizationId: string },
  input: ShortTermInput,
) {
  const unit = await db.unit.findFirst({
    where: { id: input.unitId },
    select: { id: true, assetId: true, type: true },
  });
  if (!unit) throw new AccessDeniedError("Unit not found or not permitted");
  if (!(SHORT_TERM_TYPES as readonly string[]).includes(unit.type)) {
    throw new InputError({ date: "shortTermType" });
  }
  const open = await db.shortTermPeriod.findFirst({
    where: { unitId: unit.id, endDate: null },
    select: { id: true, startDate: true },
  });

  if (input.change === "start") {
    if (open) throw new InputError({ date: "shortTermOpen" });
    const earlier = await unitPeriods(db, unit.id);
    if (earlier.some((p) => rangesOverlap(input.date, null, p.startDate, p.endDate))) {
      throw new InputError({ date: "shortTermOverlap" });
    }
    const leases = await db.lease.findMany({
      where: { unitId: unit.id, endDate: { gte: toDbDate(input.date) } },
      select: { id: true },
    });
    if (leases.length > 0) throw new InputError({ date: "leaseInForce" });
    await db.shortTermPeriod.create({
      data: {
        organizationId: user.organizationId,
        assetId: unit.assetId,
        unitId: unit.id,
        startDate: toDbDate(input.date),
        createdById: user.userId,
      },
    });
  } else {
    if (!open) throw new InputError({ date: "shortTermNotOpen" });
    if (input.date <= fromDbDate(open.startDate)) throw new InputError({ date: "endBeforeStart" });
    // Nights booked on or after the end day would have no available night.
    const later = await db.booking.count({
      where: { unitId: unit.id, status: "CONFIRMED", checkOut: { gt: toDbDate(input.date) } },
    });
    if (later > 0) throw new InputError({ date: "bookingsAfterEnd" });
    await db.shortTermPeriod.updateMany({
      where: { id: open.id },
      data: { endDate: toDbDate(input.date) },
    });
  }
  return { assetId: unit.assetId, unitId: unit.id };
}
