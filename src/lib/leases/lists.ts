import type { ScopedDb } from "@/lib/db/scoped";
import { addAgeing, ageArrears, EMPTY_AGEING, expiryState, type Ageing } from "./arrears";
import { daysBetween, fromDbDate, type DateText } from "./dates";
import { toHalalas } from "./money";

/**
 * The three Phase 4 lists, worked out from the data each time they are read,
 * so they are always current without a nightly job.
 *
 * - Arrears report (FR-09): leases with rent overdue, aged in three bands.
 *   Approved assets only (brief, rule 6: only approved records feed arrears).
 * - Expiry alerts (FR-08): leases that have ended or end within 90 days and
 *   have no later lease on the unit. All assets in scope, with their review
 *   status shown (working assumption: an alert is a prompt to act, not a total).
 * - Uncollected units (FR-10): units with a running lease and no collection
 *   recorded on it, ranked by rent overdue, then annual rent. Approved assets
 *   only, like arrears.
 *
 * Every read goes through the scoped client, so each user sees only their
 * own scope: an agent their assets, an owner their own, the portfolio
 * manager and Finance the whole organization.
 */

export type LeaseRow = {
  leaseId: string;
  assetId: string;
  assetCode: string;
  approved: boolean;
  reviewStatus: string;
  unitId: string;
  unitCode: string;
  tenantName: string;
  startDate: DateText;
  endDate: DateText;
  annualRent: number;
  collected: number;
  ageing: Ageing;
};

async function portfolioLeases(db: ScopedDb, today: DateText) {
  const [assets, units, leases] = await Promise.all([
    db.asset.findMany({ select: { id: true, code: true, reviewStatus: true } }),
    db.unit.findMany({ select: { id: true, code: true, assetId: true } }),
    db.lease.findMany(),
  ]);
  const payments = await db.payment.findMany({
    where: { leaseId: { in: leases.map((l) => l.id) } },
    select: { leaseId: true, dueDate: true, amountDue: true, amountCollected: true },
  });
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const unitById = new Map(units.map((u) => [u.id, u]));

  const rows: LeaseRow[] = [];
  for (const l of leases) {
    const unit = unitById.get(l.unitId);
    const asset = unit && assetById.get(unit.assetId);
    if (!unit || !asset) continue;
    const lines = payments
      .filter((p) => p.leaseId === l.id)
      .map((p) => ({
        dueDate: fromDbDate(p.dueDate),
        amountDue: toHalalas(p.amountDue),
        amountCollected: toHalalas(p.amountCollected),
      }));
    rows.push({
      leaseId: l.id,
      assetId: asset.id,
      assetCode: asset.code,
      approved: asset.reviewStatus === "APPROVED",
      reviewStatus: asset.reviewStatus,
      unitId: unit.id,
      unitCode: unit.code,
      tenantName: l.tenantName,
      startDate: fromDbDate(l.startDate),
      endDate: fromDbDate(l.endDate),
      annualRent: toHalalas(l.annualRent),
      collected: lines.reduce((s, p) => s + p.amountCollected, 0),
      ageing: ageArrears(lines, today),
    });
  }
  return rows;
}

const byCode = (a: LeaseRow, b: LeaseRow) =>
  a.assetCode.localeCompare(b.assetCode) || a.unitCode.localeCompare(b.unitCode);

export async function leaseLists(db: ScopedDb, today: DateText) {
  const rows = await portfolioLeases(db, today);

  const arrears = rows
    .filter((r) => r.approved && r.ageing.total > 0)
    .sort((a, b) => b.ageing.total - a.ageing.total || byCode(a, b));
  const arrearsTotal = arrears.reduce((sum, r) => addAgeing(sum, r.ageing), EMPTY_AGEING);

  const alerts = rows
    .map((r) => {
      const later = rows.some((o) => o.unitId === r.unitId && o.startDate > r.endDate);
      const state = expiryState(r, later, today);
      return state ? { ...r, state, daysLeft: daysBetween(today, r.endDate) } : null;
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => a.endDate.localeCompare(b.endDate) || byCode(a, b));

  const uncollected = rows
    .filter((r) => r.approved && r.startDate <= today && r.endDate >= today && r.collected === 0)
    .sort((a, b) => b.ageing.total - a.ageing.total || b.annualRent - a.annualRent || byCode(a, b));

  return { arrears, arrearsTotal, alerts, uncollected };
}

export type LeaseLists = Awaited<ReturnType<typeof leaseLists>>;
