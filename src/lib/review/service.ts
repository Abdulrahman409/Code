import { saveMarks, type MarkValue } from "@/lib/ai-reading/marks";
import { AccessDeniedError, InputError, type UserContext } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { REVIEW_FIELDS } from "./status";

/**
 * Moving an asset through review (Phase 5). See ./status.ts for the rules
 * and docs/PROGRESS.md ("Phase 5 decisions") for where they come from.
 *
 * Every step is an ordinary update through the scoped client, so each one is
 * in the audit log with who did it and when.
 */

const DATA_ENTITIES = [
  "Asset",
  "LandDetails",
  "WarehouseDetails",
  "BuildingDetails",
  "RestHouseDetails",
];
/** Columns that say nothing about the asset itself. */
// assetId and unitId only link a row to its parent and never change.
const IGNORED = new Set([
  "id",
  "organizationId",
  "createdAt",
  "assetId",
  "unitId",
  ...REVIEW_FIELDS,
]);

export type FieldChange = { field: string; before: unknown; after: unknown };
export type ChangeEntry = {
  id: string;
  at: Date;
  userId: string | null;
  entity: string;
  entityId: string;
  action: "CREATE" | "UPDATE" | "DELETE";
  fields: FieldChange[];
};

function fieldChanges(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  ignored: Set<string>,
): FieldChange[] {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const out: FieldChange[] = [];
  for (const field of keys) {
    if (ignored.has(field)) continue;
    const b = before?.[field] ?? null;
    const a = after?.[field] ?? null;
    if (JSON.stringify(b) !== JSON.stringify(a)) out.push({ field, before: b, after: a });
  }
  return out;
}

type AuditRow = {
  id: string;
  createdAt: Date;
  userId: string | null;
  entity: string | null;
  entityId: string | null;
  action: string;
  before: unknown;
  after: unknown;
};

function toEntries(rows: AuditRow[], ignored: Set<string>): ChangeEntry[] {
  const out: ChangeEntry[] = [];
  for (const r of rows) {
    const fields = fieldChanges(
      r.before as Record<string, unknown> | null,
      r.after as Record<string, unknown> | null,
      ignored,
    );
    if (fields.length === 0) continue;
    out.push({
      id: r.id,
      at: r.createdAt,
      userId: r.userId,
      entity: r.entity ?? "",
      entityId: r.entityId ?? "",
      action: r.action as ChangeEntry["action"],
      fields,
    });
  }
  return out;
}

/** The ids of an asset's units and leases, which the audit log is keyed by. */
async function childIds(db: ScopedDb, assetId: string) {
  const units = await db.unit.findMany({ where: { assetId }, select: { id: true } });
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { id: true },
  });
  return { unitIds: units.map((u) => u.id), leaseIds: leases.map((l) => l.id) };
}

/**
 * Every change to the asset's data since its last approval (or since it was
 * created, if never approved): the asset, its type details, units and leases.
 * Review steps themselves, collections and file uploads are left out; they
 * are in the full history (assetHistory).
 */
export async function changesSinceApproval(
  db: ScopedDb,
  asset: { id: string; approvedAt: Date | null },
) {
  const { unitIds, leaseIds } = await childIds(db, asset.id);
  const rows = await db.auditLog.findMany({
    where: {
      action: { in: ["CREATE", "UPDATE", "DELETE"] },
      ...(asset.approvedAt ? { createdAt: { gt: asset.approvedAt } } : {}),
      OR: [
        { entity: { in: DATA_ENTITIES }, entityId: asset.id },
        { entity: "Unit", entityId: { in: unitIds } },
        { entity: "Lease", entityId: { in: leaseIds } },
      ],
    },
    orderBy: { createdAt: "asc" },
  });
  const changes = toEntries(rows, IGNORED);
  return {
    changes,
    changedBy: new Set(changes.map((c) => c.userId).filter((id): id is string => !!id)),
    /** Identifies what the reviewer saw; approval is refused if it moved on. */
    lastChangeId: changes.at(-1)?.id ?? "none",
  };
}

/** Columns left out of the full history: keys and bookkeeping only. */
const HISTORY_IGNORED = new Set([
  "id",
  "organizationId",
  "createdAt",
  "updatedAt",
  "assetId",
  "unitId",
  "leaseId",
  "submissionId",
  "storageKey",
  "checksumSha256",
]);
export const HISTORY_LIMIT = 500;

/**
 * The full change history of an asset, newest first: its data, review steps,
 * units, leases, collections and attachments. Personal fields are already
 * masked in the audit log. At most HISTORY_LIMIT entries.
 */
export async function assetHistory(db: ScopedDb, assetId: string) {
  const { unitIds, leaseIds } = await childIds(db, assetId);
  const [payments, attachments] = await Promise.all([
    db.payment.findMany({ where: { leaseId: { in: leaseIds } }, select: { id: true } }),
    db.attachment.findMany({ where: { assetId }, select: { id: true } }),
  ]);
  const rows = await db.auditLog.findMany({
    where: {
      action: { in: ["CREATE", "UPDATE", "DELETE"] },
      OR: [
        { entity: { in: DATA_ENTITIES }, entityId: assetId },
        { entity: "Unit", entityId: { in: unitIds } },
        { entity: "Lease", entityId: { in: leaseIds } },
        { entity: "Payment", entityId: { in: payments.map((p) => p.id) } },
        { entity: "Attachment", entityId: { in: attachments.map((a) => a.id) } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: HISTORY_LIMIT + 1,
  });
  const entries = toEntries(rows.slice(0, HISTORY_LIMIT), HISTORY_IGNORED);
  return { entries, truncated: rows.length > HISTORY_LIMIT };
}

async function findAsset(db: ScopedDb, assetId: string) {
  const asset = await db.asset.findFirst({ where: { id: assetId } });
  if (!asset) throw new AccessDeniedError("Asset not found or not permitted");
  return asset;
}

/** The agent (or portfolio manager) says the asset is ready for review. */
export async function sendForReview(db: ScopedDb, user: UserContext, assetId: string) {
  const asset = await findAsset(db, assetId);
  if (asset.reviewStatus === "PENDING") throw new InputError({ _form: "alreadyPending" });
  if (asset.reviewStatus === "APPROVED") throw new InputError({ _form: "nothingToReview" });
  await db.asset.update({
    where: { id: asset.id },
    data: { reviewStatus: "PENDING", submittedAt: new Date(), submittedById: user.userId },
  });
  return asset.id;
}

/**
 * Approve. Refused when the asset is not waiting for review, when it changed
 * after the reviewer opened it, or when a portfolio manager approves changes
 * they made themselves (someone else must approve those).
 */
export async function approveAsset(
  db: ScopedDb,
  user: UserContext,
  assetId: string,
  seenChangeId: string,
  marks: Map<string, MarkValue> = new Map(),
) {
  const asset = await findAsset(db, assetId);
  if (asset.reviewStatus !== "PENDING") throw new InputError({ _form: "notPending" });
  const { changedBy, lastChangeId } = await changesSinceApproval(db, asset);
  if (lastChangeId !== seenChangeId) throw new InputError({ _form: "assetChangedMeanwhile" });
  if (user.role === "PORTFOLIO_MANAGER" && changedBy.has(user.userId)) {
    throw new InputError({ _form: "needsOtherApprover" });
  }
  // Every AI-read value must be marked correct or wrong first (decided 16 December 2026).
  await saveMarks(db, user, asset.id, marks);
  // Only if it is still pending: two reviewers acting at once cannot both win.
  const { count } = await db.asset.updateMany({
    where: { id: asset.id, reviewStatus: "PENDING" },
    data: {
      reviewStatus: "APPROVED",
      approvedAt: new Date(),
      approvedById: user.userId,
      returnedAt: null,
      returnedById: null,
      returnReason: null,
    },
  });
  if (count === 0) throw new InputError({ _form: "notPending" });
  await closeSubmissions(db, user, asset.id, "APPROVED", null);
  return asset.id;
}

/**
 * Entries from the field follow their asset's review (Phase 6 working
 * assumption): approved with it, or returned with the same reason.
 */
async function closeSubmissions(
  db: ScopedDb,
  user: UserContext,
  assetId: string,
  status: "APPROVED" | "RETURNED",
  reason: string | null,
) {
  await db.submission.updateMany({
    where: { assetId, status: "PENDING" },
    data: { status, reviewerId: user.userId, reviewedAt: new Date(), returnReason: reason },
  });
}

/** Return to the agent with a written reason. */
export async function returnAsset(
  db: ScopedDb,
  user: UserContext,
  assetId: string,
  reason: string,
) {
  const asset = await findAsset(db, assetId);
  if (asset.reviewStatus !== "PENDING") throw new InputError({ _form: "notPending" });
  const { count } = await db.asset.updateMany({
    where: { id: asset.id, reviewStatus: "PENDING" },
    data: {
      reviewStatus: "RETURNED",
      returnedAt: new Date(),
      returnedById: user.userId,
      returnReason: reason,
    },
  });
  if (count === 0) throw new InputError({ _form: "notPending" });
  await closeSubmissions(db, user, asset.id, "RETURNED", reason);
  return asset.id;
}

/** The review queue: assets waiting for review in the user's scope, oldest first. */
export async function reviewQueue(db: ScopedDb) {
  return db.asset.findMany({
    where: { reviewStatus: "PENDING" },
    orderBy: [{ submittedAt: "asc" }, { code: "asc" }],
    select: {
      id: true,
      code: true,
      type: true,
      district: true,
      ownerId: true,
      agentId: true,
      reviewerId: true,
      submittedAt: true,
      submittedById: true,
      approvedAt: true,
      returnReason: true,
    },
  });
}
