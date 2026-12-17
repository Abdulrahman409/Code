import type { ScopedDb } from "@/lib/db/scoped";
import { daysOverdue, outstanding, type PaymentLine } from "@/lib/leases/arrears";
import { fromDbDate, todayInRiyadh, type DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { caseDays } from "@/lib/settings/service";
import { automaticCase, mayOpenByHand, type AutomaticCase } from "./rules";

/**
 * Arrears cases as read on the cases list and the case page (after-pilot
 * item 3). An automatic case is worked out on read: it is saved the first
 * time someone records a contact on it or closes it, so there is no nightly
 * job. Reads go through the scoped client, so each user sees only their scope.
 */

export type CaseStageName = "OPEN" | "CONTACTED" | "PROMISE" | "NOTICE" | "CLOSED";

type SavedCase = {
  id: string;
  leaseId: string;
  stage: CaseStageName;
  openedAutomatically: boolean;
  openedOn: Date;
  nextStep: string | null;
  nextStepDue: Date | null;
  closedAt: Date | null;
  closeReason: string | null;
  closeNote: string | null;
};

const CASE_SELECT = {
  id: true,
  leaseId: true,
  stage: true,
  openedAutomatically: true,
  openedOn: true,
  nextStep: true,
  nextStepDue: true,
  closedAt: true,
  closeReason: true,
  closeNote: true,
} as const;

/** The day a case was closed, in Riyadh. */
export const closedDay = (closedAt: Date) => todayInRiyadh(closedAt);

function lastClosedOn(cases: SavedCase[]): DateText | null {
  const days = cases.filter((c) => c.closedAt).map((c) => closedDay(c.closedAt!));
  return days.length ? days.sort().at(-1)! : null;
}

function overdueLines(lines: PaymentLine[], today: DateText) {
  return lines.filter((p) => outstanding(p) > 0 && p.dueDate < today);
}

/** The open case on a lease: the saved one, or the automatic one not yet saved. */
export type CurrentCase =
  | {
      saved: true;
      id: string;
      stage: CaseStageName;
      automatic: boolean;
      openedOn: DateText;
      nextStep: string | null;
      nextStepDue: DateText | null;
    }
  | {
      saved: false;
      id: null;
      stage: "OPEN";
      automatic: true;
      openedOn: DateText;
      nextStep: null;
      nextStepDue: null;
    };

function currentCase(
  open: SavedCase | undefined,
  pending: AutomaticCase | null,
): CurrentCase | null {
  if (open) {
    return {
      saved: true,
      id: open.id,
      stage: open.stage,
      automatic: open.openedAutomatically,
      openedOn: fromDbDate(open.openedOn),
      nextStep: open.nextStep,
      nextStepDue: open.nextStepDue ? fromDbDate(open.nextStepDue) : null,
    };
  }
  if (pending) {
    return {
      saved: false,
      id: null,
      stage: "OPEN",
      automatic: true,
      openedOn: pending.openedOn,
      nextStep: null,
      nextStepDue: null,
    };
  }
  return null;
}

export type CaseListRow = {
  leaseId: string;
  caseId: string | null;
  assetId: string;
  assetCode: string;
  unitCode: string;
  tenantName: string;
  current: CurrentCase;
  overdue: number;
  oldestDueDate: DateText | null;
  daysLate: number;
};

export type ClosedCaseRow = {
  caseId: string;
  leaseId: string;
  assetId: string;
  assetCode: string;
  unitCode: string;
  tenantName: string;
  openedOn: DateText;
  closedOn: DateText;
  reason: string;
};

/** The cases list: open cases (oldest overdue first) and closed cases (latest first). */
export async function casesList(db: ScopedDb, today: DateText) {
  const threshold = await caseDays(db);
  const [assets, units, leases, cases] = await Promise.all([
    db.asset.findMany({ select: { id: true, code: true, reviewStatus: true } }),
    db.unit.findMany({ select: { id: true, code: true, assetId: true } }),
    db.lease.findMany({ select: { id: true, unitId: true, tenantName: true } }),
    db.arrearsCase.findMany({ select: CASE_SELECT }),
  ]);
  const payments = await db.payment.findMany({
    where: { leaseId: { in: leases.map((l) => l.id) } },
    select: { leaseId: true, dueDate: true, amountDue: true, amountCollected: true },
  });
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const unitById = new Map(units.map((u) => [u.id, u]));

  const open: CaseListRow[] = [];
  const closed: ClosedCaseRow[] = [];
  for (const lease of leases) {
    const unit = unitById.get(lease.unitId);
    const asset = unit && assetById.get(unit.assetId);
    if (!unit || !asset) continue;
    const leaseCases = cases.filter((c) => c.leaseId === lease.id) as SavedCase[];
    const where = {
      leaseId: lease.id,
      assetId: asset.id,
      assetCode: asset.code,
      unitCode: unit.code,
      tenantName: lease.tenantName,
    };
    for (const c of leaseCases.filter((c) => c.closedAt)) {
      closed.push({
        ...where,
        caseId: c.id,
        openedOn: fromDbDate(c.openedOn),
        closedOn: closedDay(c.closedAt!),
        reason: c.closeReason ?? "",
      });
    }

    const lines = payments
      .filter((p) => p.leaseId === lease.id)
      .map((p) => ({
        dueDate: fromDbDate(p.dueDate),
        amountDue: toHalalas(p.amountDue),
        amountCollected: toHalalas(p.amountCollected),
      }));
    const saved = leaseCases.find((c) => !c.closedAt);
    // Only approved records open a case by themselves, like the arrears list.
    const pending =
      asset.reviewStatus === "APPROVED"
        ? automaticCase(
            lines,
            { hasOpenCase: !!saved, lastClosedOn: lastClosedOn(leaseCases) },
            threshold,
            today,
          )
        : null;
    const current = currentCase(saved, pending);
    if (!current) continue;
    const late = overdueLines(lines, today).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    open.push({
      ...where,
      caseId: current.id,
      current,
      overdue: late.reduce((s, p) => s + outstanding(p), 0),
      oldestDueDate: late[0]?.dueDate ?? null,
      daysLate: late[0] ? daysOverdue(late[0], today) : 0,
    });
  }

  open.sort(
    (a, b) =>
      (a.oldestDueDate ?? "9999").localeCompare(b.oldestDueDate ?? "9999") ||
      a.assetCode.localeCompare(b.assetCode) ||
      a.unitCode.localeCompare(b.unitCode),
  );
  closed.sort(
    (a, b) => b.closedOn.localeCompare(a.closedOn) || a.assetCode.localeCompare(b.assetCode),
  );
  return { open, closed, threshold };
}

/**
 * Everything about one lease's cases, for the case page and the case actions.
 * Returns null when the lease is outside the user's scope.
 */
export async function leaseCaseState(db: ScopedDb, leaseId: string, today: DateText) {
  const lease = await db.lease.findFirst({
    where: { id: leaseId },
    select: { id: true, unitId: true, tenantName: true, startDate: true, endDate: true },
  });
  if (!lease) return null;
  const unit = await db.unit.findFirst({
    where: { id: lease.unitId },
    select: { id: true, code: true, assetId: true },
  });
  if (!unit) return null;
  const asset = await db.asset.findFirst({
    where: { id: unit.assetId },
    select: { id: true, code: true, reviewStatus: true },
  });
  if (!asset) return null;

  const [payments, cases, threshold] = await Promise.all([
    db.payment.findMany({
      where: { leaseId },
      select: { dueDate: true, amountDue: true, amountCollected: true },
      orderBy: { dueDate: "asc" },
    }),
    db.arrearsCase.findMany({
      where: { leaseId },
      select: CASE_SELECT,
      orderBy: { openedOn: "desc" },
    }),
    caseDays(db),
  ]);
  const lines: PaymentLine[] = payments.map((p) => ({
    dueDate: fromDbDate(p.dueDate),
    amountDue: toHalalas(p.amountDue),
    amountCollected: toHalalas(p.amountCollected),
  }));
  const saved = (cases as SavedCase[]).find((c) => !c.closedAt);
  const approved = asset.reviewStatus === "APPROVED";
  const caseState = { hasOpenCase: !!saved, lastClosedOn: lastClosedOn(cases as SavedCase[]) };
  const pending = approved ? automaticCase(lines, caseState, threshold, today) : null;
  const current = currentCase(saved, pending);

  return {
    lease: {
      id: lease.id,
      tenantName: lease.tenantName,
      startDate: fromDbDate(lease.startDate),
      endDate: fromDbDate(lease.endDate),
    },
    unit: { id: unit.id, code: unit.code },
    asset: { id: asset.id, code: asset.code, approved },
    lines,
    overdue: overdueLines(lines, today),
    current,
    pending,
    closedCases: (cases as SavedCase[]).filter((c) => c.closedAt),
    mayOpen: approved && !current && mayOpenByHand(lines, caseState, today),
    threshold,
  };
}

export type LeaseCaseState = NonNullable<Awaited<ReturnType<typeof leaseCaseState>>>;

/** Contacts of the given cases, oldest first, with their notice files. */
export async function caseContacts(db: ScopedDb, caseIds: string[]) {
  if (caseIds.length === 0) return [];
  const contacts = await db.caseContact.findMany({
    where: { caseId: { in: caseIds } },
    select: {
      id: true,
      caseId: true,
      type: true,
      date: true,
      note: true,
      nextStep: true,
      nextStepDue: true,
      createdAt: true,
      createdById: true,
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });
  const [files, users] = await Promise.all([
    db.attachment.findMany({
      where: { caseContactId: { in: contacts.map((c) => c.id) }, kind: "NOTICE" },
      select: { id: true, caseContactId: true, fileName: true },
    }),
    db.user.findMany({
      where: { id: { in: [...new Set(contacts.map((c) => c.createdById))] } },
      select: { id: true, name: true },
    }),
  ]);
  return contacts.map((c) => ({
    id: c.id,
    caseId: c.caseId,
    type: c.type,
    date: fromDbDate(c.date),
    note: c.note,
    nextStep: c.nextStep,
    nextStepDue: c.nextStepDue ? fromDbDate(c.nextStepDue) : null,
    by: users.find((u) => u.id === c.createdById)?.name ?? "",
    files: files
      .filter((f) => f.caseContactId === c.id)
      .map((f) => ({ id: f.id, fileName: f.fileName })),
  }));
}
