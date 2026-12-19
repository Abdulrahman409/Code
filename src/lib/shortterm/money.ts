import type { ScopedDb } from "@/lib/db/scoped";
import { fromDbDate, toDbDate, type DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { bookingWithin } from "./calc";

/**
 * Short-term revenue and platform commission per property from `first` up
 * to the day before `next` (after-pilot item 11 step 3), in halalas. Feeds
 * the net income page and the frozen months: what counts there is the
 * revenue after commission. Lease arrears and lease occupancy never see it.
 */
export async function shortTermByAsset(
  db: ScopedDb,
  assetIds: string[],
  first: DateText,
  next: DateText,
): Promise<Map<string, { gross: number; commission: number }>> {
  const out = new Map<string, { gross: number; commission: number }>();
  if (!assetIds.length) return out;
  const bookings = await db.booking.findMany({
    where: {
      assetId: { in: assetIds },
      checkIn: { lt: toDbDate(next) },
      checkOut: { gt: toDbDate(first) },
    },
    select: {
      assetId: true,
      platform: true,
      checkIn: true,
      checkOut: true,
      grossAmount: true,
      commission: true,
      status: true,
    },
  });
  for (const b of bookings) {
    const part = bookingWithin(
      {
        platform: b.platform,
        checkIn: fromDbDate(b.checkIn),
        checkOut: fromDbDate(b.checkOut),
        gross: toHalalas(b.grossAmount),
        commission: toHalalas(b.commission),
        cancelled: b.status === "CANCELLED",
      },
      first,
      next,
    );
    if (part.gross === 0 && part.commission === 0) continue;
    const row = out.get(b.assetId) ?? { gross: 0, commission: 0 };
    row.gross += part.gross;
    row.commission += part.commission;
    out.set(b.assetId, row);
  }
  return out;
}

/** Revenue after commission per property, in the shape the money reports add up. */
export async function shortTermNet(
  db: ScopedDb,
  assetIds: string[],
  first: DateText,
  next: DateText,
): Promise<{ assetId: string; halalas: number }[]> {
  const sums = await shortTermByAsset(db, assetIds, first, next);
  return [...sums].map(([assetId, s]) => ({ assetId, halalas: s.gross - s.commission }));
}
