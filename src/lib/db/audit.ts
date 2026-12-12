import type { AuditAction } from "@/generated/prisma/enums";
import { rootDb } from "./client";

/**
 * Writes one audit entry (NFR-05). Uses the base client because the audit
 * log is append-only and must be written even when the caller's own scope
 * would not allow it (for example a denied access attempt).
 *
 * Never put passwords, tokens or free-text personal data in `before`/`after`
 * from outside the extension: data changes are captured automatically by
 * src/lib/db/scoped.ts.
 */
export async function writeAudit(entry: {
  organizationId: string | null;
  userId: string | null;
  action: AuditAction;
  entity?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
}) {
  await rootDb.auditLog.create({
    data: {
      organizationId: entry.organizationId,
      userId: entry.userId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      before: toJson(entry.before),
      after: toJson(entry.after),
    },
  });
}

/** Converts Decimal, Date and BigInt values into plain JSON. */
export function toJson(value: unknown) {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}
