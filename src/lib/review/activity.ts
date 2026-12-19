import type { ScopedDb } from "@/lib/db/scoped";
import { assetHistory, auditEntries } from "./service";

/**
 * The activity log shown at the bottom of a record's page (design gaps D17):
 * the latest changes to the record and the records that belong to it, from
 * the audit log. Every id is read through the caller's scope first, so the
 * log shows nothing the user could not open. Personal fields are masked in
 * the audit log itself.
 */

export const ACTIVITY_LIMIT = 20;

/** The asset, its type details, units, leases, payments, expenses and files. */
export function assetActivity(db: ScopedDb, assetId: string, limit = ACTIVITY_LIMIT) {
  return assetHistory(db, assetId, limit);
}

/** The lease, its payments and its files. */
export async function leaseActivity(db: ScopedDb, leaseId: string, limit = ACTIVITY_LIMIT) {
  const [payments, files] = await Promise.all([
    db.payment.findMany({ where: { leaseId }, select: { id: true } }),
    db.attachment.findMany({ where: { leaseId }, select: { id: true } }),
  ]);
  return auditEntries(
    db,
    [
      { entity: "Lease", ids: [leaseId] },
      { entity: "Payment", ids: payments.map((p) => p.id) },
      { entity: "Attachment", ids: files.map((f) => f.id) },
    ],
    limit,
  );
}

/** The request, its work order steps and its photos and invoice. */
export async function maintenanceActivity(db: ScopedDb, requestId: string, limit = ACTIVITY_LIMIT) {
  const files = await db.attachment.findMany({
    where: { maintenanceRequestId: requestId },
    select: { id: true },
  });
  return auditEntries(
    db,
    [
      { entity: "MaintenanceRequest", ids: [requestId] },
      { entity: "Attachment", ids: files.map((f) => f.id) },
    ],
    limit,
  );
}

/** The expense and its receipts. */
export async function expenseActivity(db: ScopedDb, expenseId: string, limit = ACTIVITY_LIMIT) {
  const files = await db.attachment.findMany({ where: { expenseId }, select: { id: true } });
  return auditEntries(
    db,
    [
      { entity: "Expense", ids: [expenseId] },
      { entity: "Attachment", ids: files.map((f) => f.id) },
    ],
    limit,
  );
}

/** One document type's records on a property or unit (current and earlier) and their scans. */
export async function complianceActivity(db: ScopedDb, documentIds: string[]) {
  const files = await db.attachment.findMany({
    where: { complianceDocumentId: { in: documentIds } },
    select: { id: true },
  });
  return auditEntries(
    db,
    [
      { entity: "ComplianceDocument", ids: documentIds },
      { entity: "Attachment", ids: files.map((f) => f.id) },
    ],
    ACTIVITY_LIMIT,
  );
}

/** Every saved case on the lease, its contacts and their notice files. */
export async function caseActivity(db: ScopedDb, leaseId: string) {
  const cases = await db.arrearsCase.findMany({ where: { leaseId }, select: { id: true } });
  const caseIds = cases.map((c) => c.id);
  const contacts = await db.caseContact.findMany({
    where: { caseId: { in: caseIds } },
    select: { id: true },
  });
  const contactIds = contacts.map((c) => c.id);
  const files = await db.attachment.findMany({
    where: { caseContactId: { in: contactIds } },
    select: { id: true },
  });
  return auditEntries(
    db,
    [
      { entity: "ArrearsCase", ids: caseIds },
      { entity: "CaseContact", ids: contactIds },
      { entity: "Attachment", ids: files.map((f) => f.id) },
    ],
    ACTIVITY_LIMIT,
  );
}

/** Labels for records outside an asset's own tree. */
export function recordLabeller(t: (key: string) => string) {
  return (entity: string) => t(`activity.entity.${entity in ENTITY_KEYS ? entity : "other"}`);
}
const ENTITY_KEYS = {
  AssetShare: 1,
  Expense: 1,
  Lease: 1,
  Payment: 1,
  Attachment: 1,
  MaintenanceRequest: 1,
  ComplianceDocument: 1,
  ArrearsCase: 1,
  CaseContact: 1,
};
