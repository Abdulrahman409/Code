import type { ScopedDb } from "@/lib/db/scoped";
import { toDbDate, type DateText } from "@/lib/leases/dates";

/**
 * The units among `unitIds` that are let by the night on `day` (after-pilot
 * item 11, agreed 19 December 2026). Such a unit is taken out of the lease
 * occupancy counts, since it has no lease and is not vacant, and it counts as
 * in use for the vacant property fee, so it never makes a building owe it.
 */
export async function shortTermOn(
  db: ScopedDb,
  unitIds: string[],
  day: DateText,
): Promise<Set<string>> {
  if (!unitIds.length) return new Set();
  const periods = await db.shortTermPeriod.findMany({
    where: {
      unitId: { in: unitIds },
      startDate: { lte: toDbDate(day) },
      OR: [{ endDate: null }, { endDate: { gt: toDbDate(day) } }],
    },
    select: { unitId: true },
  });
  return new Set(periods.map((p) => p.unitId));
}
