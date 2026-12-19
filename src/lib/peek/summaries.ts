import { can } from "@/lib/authz/permissions";
import type { UserContext } from "@/lib/authz/types";
import { complianceAlerts } from "@/lib/compliance/queries";
import { holderNames, type ScopedDb } from "@/lib/db/scoped";
import { ageArrears, expiryState } from "@/lib/leases/arrears";
import { fromDbDate, type DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { occupancyByUnit } from "@/lib/leases/queries";
import { requestDetail } from "@/lib/maintenance/queries";
import { assetShares } from "@/lib/shares/service";

/**
 * The read-only summaries shown in the side drawer (design gaps D16). Every
 * read goes through the caller's scoped client, so a summary is null for a
 * record the user may not open, exactly like the full page. Amounts are in
 * halalas.
 */

const OPEN_STEPS = ["RECEIVED", "ACCEPTED", "WAITING_APPROVAL", "SENT", "VISITED"] as const;

export async function assetSummary(db: ScopedDb, user: UserContext, id: string, today: DateText) {
  const asset = await db.asset.findFirst({
    where: { id },
    select: {
      id: true,
      code: true,
      name: true,
      type: true,
      city: true,
      district: true,
      reviewStatus: true,
      ownerId: true,
      agentId: true,
    },
  });
  if (!asset) return null;
  // Names through holderNames: a co-owner may not read the other owners' records.
  const [names, shares, agent, units] = await Promise.all([
    holderNames(user, [asset.id]),
    assetShares(db, asset.id),
    asset.agentId
      ? db.agent.findFirst({ where: { id: asset.agentId }, select: { name: true } })
      : null,
    db.unit.findMany({
      where: { assetId: id },
      select: { id: true, occupancy: true, vacancyStartDate: true },
    }),
  ]);
  const occupancy = await occupancyByUnit(db, units, today);
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { id: true },
  });
  const payments = await db.payment.findMany({
    where: { leaseId: { in: leases.map((l) => l.id) } },
    select: { dueDate: true, amountDue: true, amountCollected: true },
  });
  const lines = payments.map((p) => ({
    dueDate: fromDbDate(p.dueDate),
    amountDue: toHalalas(p.amountDue),
    amountCollected: toHalalas(p.amountCollected),
  }));
  const year = today.slice(0, 4);
  const [openRequests, alerts] = await Promise.all([
    can(user.role, "maintenance:read")
      ? db.maintenanceRequest.count({ where: { assetId: id, status: { in: [...OPEN_STEPS] } } })
      : null,
    can(user.role, "compliance:read") ? complianceAlerts(db, today) : null,
  ]);
  const mine = alerts?.rows.filter((r) => r.assetId === id) ?? null;
  return {
    ...asset,
    owner: names.get(asset.ownerId) ?? null,
    shares: shares && {
      total: shares.total,
      rows: shares.rows.map((r) => ({ name: names.get(r.ownerId) ?? "—", parts: r.parts })),
    },
    agent: agent?.name ?? null,
    units: units.length,
    leased: [...occupancy.values()].filter((o) => o.occupancy === "OCCUPIED").length,
    rentThisYear: lines
      .filter((l) => l.dueDate.startsWith(year))
      .reduce((s, l) => s + l.amountDue, 0),
    arrears: ageArrears(lines, today).total,
    openRequests,
    compliance: mine && {
      expired: mine.filter((r) => r.kind === "EXPIRED").length,
      missing: mine.filter((r) => r.kind === "MISSING").length,
      dueSoon: mine.filter((r) => r.kind === "DUE_SOON").length,
    },
  };
}
export type AssetSummary = NonNullable<Awaited<ReturnType<typeof assetSummary>>>;

export async function leaseSummary(db: ScopedDb, user: UserContext, id: string, today: DateText) {
  const lease = await db.lease.findFirst({ where: { id } });
  if (!lease) return null;
  const unit = await db.unit.findFirst({
    where: { id: lease.unitId },
    select: { id: true, code: true, assetId: true },
  });
  if (!unit) return null;
  const [asset, payments, later, openCase] = await Promise.all([
    db.asset.findFirst({ where: { id: unit.assetId }, select: { id: true, code: true } }),
    db.payment.findMany({
      where: { leaseId: id },
      select: { dueDate: true, amountDue: true, amountCollected: true },
    }),
    db.lease.findFirst({
      where: { unitId: unit.id, startDate: { gt: lease.endDate } },
      select: { id: true },
    }),
    can(user.role, "case:read")
      ? db.arrearsCase.findFirst({
          where: { leaseId: id, closedAt: null },
          select: { stage: true },
        })
      : null,
  ]);
  if (!asset) return null;
  const lines = payments.map((p) => ({
    dueDate: fromDbDate(p.dueDate),
    amountDue: toHalalas(p.amountDue),
    amountCollected: toHalalas(p.amountCollected),
  }));
  const startDate = fromDbDate(lease.startDate);
  const endDate = fromDbDate(lease.endDate);
  return {
    id: lease.id,
    assetId: asset.id,
    assetCode: asset.code,
    unitId: unit.id,
    unitCode: unit.code,
    tenantName: lease.tenantName,
    startDate,
    endDate,
    annualRent: toHalalas(lease.annualRent),
    paymentFrequency: lease.paymentFrequency,
    collected: lines.reduce((s, l) => s + l.amountCollected, 0),
    arrears: ageArrears(lines, today).total,
    expiry: expiryState({ startDate, endDate }, !!later, today),
    caseStage: openCase?.stage ?? null,
  };
}
export type LeaseSummary = NonNullable<Awaited<ReturnType<typeof leaseSummary>>>;

export async function expenseSummary(db: ScopedDb, id: string) {
  const expense = await db.expense.findFirst({
    where: { id },
    select: {
      id: true,
      assetId: true,
      type: true,
      date: true,
      amount: true,
      note: true,
      createdBy: { select: { name: true } },
    },
  });
  if (!expense) return null;
  const [asset, receipts] = await Promise.all([
    db.asset.findFirst({ where: { id: expense.assetId }, select: { code: true } }),
    db.attachment.findMany({
      where: { expenseId: id, kind: { in: ["RECEIPT", "INVOICE"] } },
      orderBy: { uploadedAt: "asc" },
      select: { id: true },
    }),
  ]);
  return {
    id: expense.id,
    assetId: expense.assetId,
    assetCode: asset?.code ?? "",
    type: expense.type,
    date: fromDbDate(expense.date),
    amount: toHalalas(expense.amount),
    note: expense.note,
    recordedBy: expense.createdBy?.name ?? null,
    receipts: receipts.map((r) => r.id),
  };
}
export type ExpenseSummary = NonNullable<Awaited<ReturnType<typeof expenseSummary>>>;

export async function requestSummary(db: ScopedDb, id: string, now = new Date()) {
  const r = await requestDetail(db, id, now);
  if (!r) return null;
  // The tenant's phone and the description never go into the drawer.
  return {
    id: r.id,
    ticketNumber: r.ticketNumber,
    assetId: r.assetId,
    assetCode: r.assetCode,
    unitCode: r.unitCode,
    jobType: r.jobType,
    status: r.status,
    source: r.source,
    contractorName: r.contractorName,
    estimatedCost: r.estimatedCost,
    finalCost: r.finalCost,
    late: r.late,
    createdAt: r.createdAt,
  };
}
export type RequestSummary = NonNullable<Awaited<ReturnType<typeof requestSummary>>>;
