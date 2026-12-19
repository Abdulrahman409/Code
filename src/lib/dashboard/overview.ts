import type { ScopedDb } from "@/lib/db/scoped";
import { dashboardAssets, summarize, type DashboardAsset } from "@/lib/dashboard/owner";
import { collection, type Instalment } from "@/lib/dashboard/scorecards";
import { addMonths, fromDbDate, type DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { WHOLE, type ShareLens } from "@/lib/shares/lens";

/**
 * The portfolio overview: the same approved assets and figures as the owner
 * page, shown as a map, a twelve-month collection chart and one card per asset.
 * It adds nothing to the rules; it reads the owner page rows
 * (src/lib/dashboard/owner.ts) and adds where each asset is and its latest photo.
 */

export const MONTHS = 12;

export type MonthCollection = { month: string; dueHalalas: number; collectedHalalas: number };

/**
 * Rent due and collected per calendar month, for the twelve months ending with
 * today's month, oldest first. A month counts the instalments due in it, up to
 * today for the current month, and what was collected on those instalments.
 * An overpaid instalment does not cover another one.
 */
export function monthlyCollection(lines: Instalment[], today: DateText): MonthCollection[] {
  const first = addMonths(`${today.slice(0, 7)}-01`, -(MONTHS - 1));
  const months: MonthCollection[] = Array.from({ length: MONTHS }, (_, i) => ({
    month: addMonths(first, i).slice(0, 7),
    dueHalalas: 0,
    collectedHalalas: 0,
  }));
  const index = new Map(months.map((m, i) => [m.month, i]));
  for (const l of lines) {
    if (l.dueDate > today) continue;
    const i = index.get(l.dueDate.slice(0, 7));
    if (i === undefined) continue;
    months[i].dueHalalas += l.amountDue;
    months[i].collectedHalalas += Math.min(l.amountCollected, l.amountDue);
  }
  return months;
}

export type OverviewAsset = DashboardAsset & {
  district: string | null;
  latitude: number | null;
  longitude: number | null;
  photoId: string | null;
};

/** Everything the overview page shows, for the approved assets the user may see. */
export async function portfolioOverview(db: ScopedDb, day: DateText, lens: ShareLens = WHOLE) {
  const { rows } = await dashboardAssets(db, day, lens);
  const ids = rows.map((r) => r.assetId);
  const [places, photos, units] = await Promise.all([
    db.asset.findMany({
      where: { id: { in: ids } },
      select: { id: true, district: true, latitude: true, longitude: true },
    }),
    db.attachment.findMany({
      where: { assetId: { in: ids }, kind: "PHOTO" },
      select: { id: true, assetId: true },
      orderBy: { uploadedAt: "desc" },
    }),
    db.unit.findMany({ where: { assetId: { in: ids } }, select: { id: true, assetId: true } }),
  ]);
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { id: true, unitId: true },
  });
  const payments = await db.payment.findMany({
    where: { leaseId: { in: leases.map((l) => l.id) } },
    select: { leaseId: true, dueDate: true, amountDue: true, amountCollected: true },
  });
  const unitAsset = new Map(units.map((u) => [u.id, u.assetId]));
  const leaseAsset = new Map(leases.map((l) => [l.id, unitAsset.get(l.unitId) ?? ""]));

  const place = new Map(places.map((p) => [p.id, p]));
  const photo = new Map<string, string>();
  for (const p of photos) if (p.assetId && !photo.has(p.assetId)) photo.set(p.assetId, p.id);
  const num = (v: { toString(): string } | null | undefined) => (v == null ? null : Number(v));

  const assets: OverviewAsset[] = rows.map((r) => {
    const p = place.get(r.assetId);
    return {
      ...r,
      district: p?.district ?? null,
      latitude: num(p?.latitude),
      longitude: num(p?.longitude),
      photoId: photo.get(r.assetId) ?? null,
    };
  });
  // Each instalment counts the viewer's share of a co-owned property.
  const lines: Instalment[] = payments.map((p) => {
    const asset = leaseAsset.get(p.leaseId) ?? "";
    return {
      dueDate: fromDbDate(p.dueDate),
      amountDue: lens.part(asset, toHalalas(p.amountDue)),
      amountCollected: lens.part(asset, toHalalas(p.amountCollected)),
    };
  });

  return {
    ...summarize(rows),
    assets,
    months: monthlyCollection(lines, day),
    year: collection(lines, day),
  };
}
