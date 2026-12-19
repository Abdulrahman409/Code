import type { ScopedDb } from "@/lib/db/scoped";
import { toHalalas } from "@/lib/leases/money";
import { isLate, isOpen, isOverPrice, visitDue, type MaintenanceStatusName } from "./rules";

/**
 * Maintenance lists and pages (after-pilot item 1). Every read goes through
 * the scoped client, so agents see their assigned properties and owners
 * their own; flags are worked out on each visit.
 */

const money = (v: { toString(): string } | null) => (v === null ? null : v.toString());

const ROW_SELECT = {
  id: true,
  ticketNumber: true,
  status: true,
  source: true,
  createdAt: true,
  sentAt: true,
  visitedAt: true,
  doneAt: true,
  cancelledAt: true,
  responseHours: true,
  agreedPrice: true,
  estimatedCost: true,
  finalCost: true,
  asset: { select: { id: true, code: true, type: true, district: true } },
  unit: { select: { code: true } },
  jobType: { select: { name: true } },
  contractor: { select: { id: true, name: true } },
} as const;

export type RequestRow = {
  id: string;
  ticketNumber: string | null;
  status: MaintenanceStatusName;
  source: "STAFF" | "TENANT";
  createdAt: Date;
  assetId: string;
  assetCode: string;
  assetType: string;
  district: string | null;
  unitCode: string | null;
  jobType: string;
  contractorId: string | null;
  contractorName: string | null;
  estimatedCost: string | null;
  finalCost: string | null;
  agreedPrice: string | null;
  sentAt: Date | null;
  visitedAt: Date | null;
  due: Date | null;
  late: boolean | null;
  overPrice: boolean | null;
  closedAt: Date | null;
};

type RawRow = {
  id: string;
  ticketNumber: string | null;
  status: string;
  source: string;
  createdAt: Date;
  sentAt: Date | null;
  visitedAt: Date | null;
  doneAt: Date | null;
  cancelledAt: Date | null;
  responseHours: number | null;
  agreedPrice: { toString(): string } | null;
  estimatedCost: { toString(): string } | null;
  finalCost: { toString(): string } | null;
  asset: { id: string; code: string; type: string; district: string | null };
  unit: { code: string } | null;
  jobType: { name: string };
  contractor: { id: string; name: string } | null;
};

function toRow(r: RawRow, now: Date): RequestRow {
  const status = r.status as MaintenanceStatusName;
  // A cancelled order is not counted late: nobody is waiting for it any more.
  const late = status === "CANCELLED" ? null : isLate(r, now);
  return {
    id: r.id,
    ticketNumber: r.ticketNumber,
    status,
    source: r.source as "STAFF" | "TENANT",
    createdAt: r.createdAt,
    assetId: r.asset.id,
    assetCode: r.asset.code,
    assetType: r.asset.type,
    district: r.asset.district,
    unitCode: r.unit?.code ?? null,
    jobType: r.jobType.name,
    contractorId: r.contractor?.id ?? null,
    contractorName: r.contractor?.name ?? null,
    estimatedCost: money(r.estimatedCost),
    finalCost: money(r.finalCost),
    agreedPrice: money(r.agreedPrice),
    sentAt: r.sentAt,
    visitedAt: r.visitedAt,
    due: r.sentAt && r.responseHours !== null ? visitDue(r.sentAt, r.responseHours) : null,
    late,
    overPrice: isOverPrice(money(r.finalCost), money(r.agreedPrice)),
    closedAt: r.doneAt ?? r.cancelledAt,
  };
}

/** Steps in the order the list shows them: what needs someone first. */
const STEP_ORDER: Record<MaintenanceStatusName, number> = {
  RECEIVED: 0,
  WAITING_APPROVAL: 1,
  ACCEPTED: 2,
  SENT: 3,
  VISITED: 4,
  DONE: 5,
  CANCELLED: 6,
};

/** Open requests (late first, then by step, oldest first) and the latest closed ones. */
export async function maintenanceList(db: ScopedDb, now = new Date(), closedLimit = 50) {
  const [openRaw, closedRaw] = await Promise.all([
    db.maintenanceRequest.findMany({
      where: { status: { in: ["RECEIVED", "ACCEPTED", "WAITING_APPROVAL", "SENT", "VISITED"] } },
      select: ROW_SELECT,
      orderBy: { createdAt: "asc" },
    }),
    db.maintenanceRequest.findMany({
      where: { status: { in: ["DONE", "CANCELLED"] } },
      select: ROW_SELECT,
      orderBy: { updatedAt: "desc" },
      take: closedLimit,
    }),
  ]);
  const open = (openRaw as RawRow[])
    .map((r) => toRow(r, now))
    .sort(
      (a, b) =>
        Number(b.late === true) - Number(a.late === true) ||
        STEP_ORDER[a.status] - STEP_ORDER[b.status] ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );
  const closed = (closedRaw as RawRow[]).map((r) => toRow(r, now));
  return { open, closed };
}

/** One request with its photos, invoice and who did what. Null when out of scope. */
export async function requestDetail(db: ScopedDb, id: string, now = new Date()) {
  const raw = await db.maintenanceRequest.findFirst({
    where: { id },
    select: {
      ...ROW_SELECT,
      description: true,
      tenantPhone: true,
      reporterName: true,
      category: true,
      cancelReason: true,
      expenseId: true,
      approvedAt: true,
      acceptedAt: true,
      jobTypeId: true,
      createdBy: { select: { name: true } },
      acceptedBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      cancelledBy: { select: { name: true } },
    },
  });
  if (!raw) return null;
  const files = await db.attachment.findMany({
    where: { maintenanceRequestId: id },
    orderBy: { uploadedAt: "asc" },
    select: { id: true, kind: true, fileName: true, mimeType: true },
  });
  const row = toRow(raw as RawRow, now);
  return {
    ...row,
    open: isOpen(row.status),
    description: raw.description,
    tenantPhone: raw.tenantPhone,
    reporterName: raw.reporterName,
    category: raw.category,
    cancelReason: raw.cancelReason,
    expenseId: raw.expenseId,
    jobTypeId: raw.jobTypeId,
    acceptedAt: raw.acceptedAt,
    approvedAt: raw.approvedAt,
    doneAt: raw.doneAt,
    cancelledAt: raw.cancelledAt,
    createdBy: raw.createdBy?.name ?? null,
    acceptedBy: raw.acceptedBy?.name ?? null,
    approvedBy: raw.approvedBy?.name ?? null,
    cancelledBy: raw.cancelledBy?.name ?? null,
    photos: files.filter((f) => f.kind === "MAINTENANCE_PHOTO"),
    invoice: files.find((f) => f.kind === "INVOICE") ?? null,
  };
}
export type RequestDetail = NonNullable<Awaited<ReturnType<typeof requestDetail>>>;

/** Active contractors with their agreed price for a job type, for the order form. */
export async function contractorChoices(db: ScopedDb, jobTypeId: string) {
  const contractors = await db.contractor.findMany({
    where: { active: true },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const rates = await db.contractorRate.findMany({
    where: { jobTypeId, contractorId: { in: contractors.map((c) => c.id) } },
    select: { contractorId: true, agreedPrice: true, responseHours: true },
  });
  return contractors.map((c) => {
    const rate = rates.find((r) => r.contractorId === c.id);
    return {
      id: c.id,
      name: c.name,
      agreedPrice: rate ? rate.agreedPrice.toString() : null,
      responseHours: rate?.responseHours ?? null,
    };
  });
}

/** Properties and units a request can be raised on, within the user's scope. */
export async function requestTargets(db: ScopedDb) {
  const assets = await db.asset.findMany({
    select: { id: true, code: true, type: true },
    orderBy: { code: "asc" },
  });
  const units = await db.unit.findMany({
    where: { assetId: { in: assets.map((a) => a.id) } },
    select: { id: true, code: true, assetId: true },
    orderBy: { code: "asc" },
  });
  return assets.map((a) => ({
    ...a,
    units: units.filter((u) => u.assetId === a.id).map((u) => ({ id: u.id, code: u.code })),
  }));
}

export type ContractorSummary = {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  active: boolean;
  rates: { jobTypeId: string; jobType: string; agreedPrice: string; responseHours: number }[];
  done: number;
  open: number;
  late: number;
  overPrice: number;
  /** Final cost above the agreed price, summed, in halalas. */
  overHalalas: number;
};

/**
 * Contractors with their prices and their record: orders finished and open,
 * late visits and costs above the agreed price. Counted only over requests
 * the user can see.
 */
export async function contractorList(db: ScopedDb, now = new Date()): Promise<ContractorSummary[]> {
  const [contractors, rates, orders] = await Promise.all([
    db.contractor.findMany({
      select: { id: true, name: true, phone: true, note: true, active: true },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
    db.contractorRate.findMany({
      select: {
        contractorId: true,
        jobTypeId: true,
        agreedPrice: true,
        responseHours: true,
        jobType: { select: { name: true, sortOrder: true } },
      },
    }),
    db.maintenanceRequest.findMany({
      where: { contractorId: { not: null }, status: { not: "CANCELLED" } },
      select: {
        contractorId: true,
        status: true,
        sentAt: true,
        visitedAt: true,
        responseHours: true,
        finalCost: true,
        agreedPrice: true,
      },
    }),
  ]);
  return contractors.map((c) => {
    const mine = orders.filter((o) => o.contractorId === c.id);
    let late = 0;
    let overPrice = 0;
    let overHalalas = 0;
    for (const o of mine) {
      if (isLate(o, now)) late += 1;
      if (isOverPrice(money(o.finalCost), money(o.agreedPrice))) {
        overPrice += 1;
        overHalalas += toHalalas(o.finalCost!) - toHalalas(o.agreedPrice!);
      }
    }
    return {
      ...c,
      rates: rates
        .filter((r) => r.contractorId === c.id)
        .sort((a, b) => a.jobType.sortOrder - b.jobType.sortOrder)
        .map((r) => ({
          jobTypeId: r.jobTypeId,
          jobType: r.jobType.name,
          agreedPrice: r.agreedPrice.toString(),
          responseHours: r.responseHours,
        })),
      done: mine.filter((o) => o.status === "DONE").length,
      open: mine.filter((o) => o.status !== "DONE").length,
      late,
      overPrice,
      overHalalas,
    };
  });
}

/** One contractor's orders, for the contractor's page. */
export async function contractorOrders(db: ScopedDb, contractorId: string, now = new Date()) {
  const raw = await db.maintenanceRequest.findMany({
    where: { contractorId },
    select: ROW_SELECT,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (raw as RawRow[]).map((r) => toRow(r, now));
}
