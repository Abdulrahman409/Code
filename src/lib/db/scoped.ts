import { Prisma } from "@/generated/prisma/client";
import { ORG_WIDE_ROLES } from "@/lib/authz/permissions";
import { rowScope } from "@/lib/authz/scope";
import { AccessDeniedError, type UserContext } from "@/lib/authz/types";
import { toJson } from "./audit";
import { TOKEN_PATTERN } from "@/lib/maintenance/tenant-rules";
import { rootDb } from "./client";

/**
 * Tenant isolation, enforced in one place.
 *
 * `getScopedDb(user)` returns a Prisma client that:
 *  1. Adds `organizationId = user's organization` to every read, update and
 *     delete, and stamps it on every create.
 *  2. Adds the row scope for the user's role (owner, assigned agent,
 *     assigned reviewer) from src/lib/authz/scope.ts.
 *  3. Checks that every foreign key written (assetId, unitId, ...) points to
 *     a row the user can see, so nobody can attach data to another
 *     organization's records by guessing an ID.
 *  4. Writes an audit entry, with the value before and after, for every change.
 *
 * Rules for code that uses it:
 *  - Write foreign keys as scalar fields (`assetId: "..."`), not nested
 *    `connect` or nested `create`. Nested writes are refused.
 *  - `include` and `select` of related lists are not filtered. Query the
 *    child model directly instead of reading it through a parent.
 *
 * Role checks ("may an agent assign assets at all") are separate and live in
 * src/lib/authz/guard.ts, which sits on top of this client.
 */

/** Models whose rows carry organizationId. */
const TENANT_MODELS = new Set([
  "Owner",
  "User",
  "Agent",
  "Asset",
  "LandDetails",
  "WarehouseDetails",
  "BuildingDetails",
  "RestHouseDetails",
  "Unit",
  "Lease",
  "Payment",
  "Attachment",
  "Submission",
  "AiReadingCall",
  "AiFieldMark",
  "ClassificationRule",
  "FeeParameter",
  "Setting",
  "AuditLog",
  "ImportBatch",
  "ImportMapping",
  "ImportDuplicate",
  "Expense",
  "ArrearsCase",
  "CaseContact",
  "JobType",
  "Contractor",
  "ContractorRate",
  "MaintenanceRequest",
  "TenantTile",
  "TicketCounter",
  "DocumentType",
  "ComplianceDocument",
  "SnapshotMonth",
  "AssetMonth",
  "AssetShare",
  "DeclineThreshold",
  "ScenarioSetting",
  "Scenario",
  "ScenarioChoice",
  "ShortTermPeriod",
  "Booking",
  "StatementBatch",
  "StatementMapping",
  "CalendarLink",
  "CalendarBlock",
]);

/** Authentication tables: only Better Auth may touch them, through rootDb. */
const BLOCKED_MODELS = new Set(["Session", "Account", "Verification", "RateLimit"]);

/** Read-only through the scoped client. */
// TicketCounter: only the database trigger that numbers maintenance requests writes it.
const READ_ONLY_MODELS = new Set(["AuditLog", "TicketCounter"]);

/**
 * Register records are never deleted (decided 14 December 2026): they stay,
 * and every change is in the audit log.
 */
const NO_DELETE_MODELS = new Set([
  "Owner",
  "Asset",
  "LandDetails",
  "WarehouseDetails",
  "BuildingDetails",
  "RestHouseDetails",
  "Unit",
  "Lease",
  "Attachment",
  "ImportBatch",
  "ImportDuplicate",
  "Expense",
  "ArrearsCase",
  "CaseContact",
  "JobType",
  "Contractor",
  "ContractorRate",
  "MaintenanceRequest",
  "DocumentType",
  "ComplianceDocument",
]);

/**
 * Personal data kept out of the audit log (CLAUDE.md: tenant names and phone
 * numbers never go into logs). The entry keeps the field, masked, and says
 * whether it changed.
 */
const PERSONAL_FIELDS: Record<string, string[]> = {
  Lease: ["tenantName"],
  // The tenant link's secret: anyone with it can send requests for the unit.
  Unit: ["maintenanceToken"],
  // Case notes may hold what the tenant said, phone numbers or addresses.
  ArrearsCase: ["nextStep", "closeNote"],
  CaseContact: ["note", "nextStep"],
  // Maintenance requests may hold what the tenant wrote and their phone number.
  MaintenanceRequest: ["description", "tenantPhone", "reporterName", "cancelReason"],
  Contractor: ["phone"],
  Owner: ["contactPhone"],
  Agent: ["contactPhone"],
  // A calendar link is a secret: whoever holds it can read the unit's calendar.
  CalendarLink: ["url"],
  // AI lease readings hold the tenant's name.
  Submission: ["suggestedValues"],
};
export const MASKED = "[hidden]";
export const MASKED_CHANGED = "[hidden, changed]";

function maskPersonal(
  model: string,
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
) {
  const fields = PERSONAL_FIELDS[model];
  if (!fields) return { before, after };
  const hide = (row: Record<string, unknown>, key: string, value: string) =>
    row[key] === null || row[key] === undefined ? row[key] : value;
  const b = before ? { ...before } : before;
  const a = after ? { ...after } : after;
  for (const key of fields) {
    const changed = before && after && before[key] !== after[key];
    if (b) b[key] = hide(b, key, MASKED);
    if (a) a[key] = hide(a, key, changed ? MASKED_CHANGED : MASKED);
  }
  return { before: b, after: a };
}

/** File bytes (a company logo) are recorded in the audit log by size only. */
function withoutBytes(row: Record<string, unknown> | null | undefined) {
  if (!row) return row;
  const out = { ...row };
  for (const [key, value] of Object.entries(out)) {
    if (value instanceof Uint8Array) out[key] = `[file, ${value.byteLength} bytes]`;
  }
  return out;
}

/** Not audited: logs of their own. */
// AssetMonth: one frozen row per property per month, written only by the
// snapshot job; its month (SnapshotMonth) is audited instead.
// CalendarBlock: nights copied from a booking app on every refresh; the link is audited instead.
const UNAUDITED_MODELS = new Set(["AuditLog", "AiReadingCall", "AssetMonth", "CalendarBlock"]);

/** Frozen monthly figures: only the snapshot job writes them, and it writes nothing else. */
const SNAPSHOT_MODELS = new Set(["SnapshotMonth", "AssetMonth"]);

/** Foreign keys that must point to a row the user can see. */
const PARENT_KEYS: Record<string, Record<string, string>> = {
  Owner: { aiConsentRecordedById: "User" },
  User: { ownerId: "Owner", agentId: "Agent" },
  Agent: { defaultReviewerId: "User" },
  Expense: { assetId: "Asset", unitId: "Unit", createdById: "User" },
  ArrearsCase: { assetId: "Asset", leaseId: "Lease", openedById: "User", closedById: "User" },
  CaseContact: { caseId: "ArrearsCase", assetId: "Asset", createdById: "User" },
  ContractorRate: { contractorId: "Contractor", jobTypeId: "JobType" },
  TenantTile: { jobTypeId: "JobType" },
  MaintenanceRequest: {
    assetId: "Asset",
    unitId: "Unit",
    jobTypeId: "JobType",
    contractorId: "Contractor",
    expenseId: "Expense",
    createdById: "User",
    acceptedById: "User",
    approvedById: "User",
    cancelledById: "User",
  },
  ComplianceDocument: {
    assetId: "Asset",
    unitId: "Unit",
    documentTypeId: "DocumentType",
    replacedById: "ComplianceDocument",
    createdById: "User",
  },
  Asset: {
    ownerId: "Owner",
    agentId: "Agent",
    reviewerId: "User",
    approvedById: "User",
    submittedById: "User",
    returnedById: "User",
    importBatchId: "ImportBatch",
  },
  LandDetails: { assetId: "Asset" },
  WarehouseDetails: { assetId: "Asset" },
  BuildingDetails: { assetId: "Asset" },
  RestHouseDetails: { assetId: "Asset" },
  Unit: { assetId: "Asset" },
  Lease: { unitId: "Unit" },
  Payment: { leaseId: "Lease" },
  Attachment: {
    assetId: "Asset",
    leaseId: "Lease",
    submissionId: "Submission",
    expenseId: "Expense",
    caseContactId: "CaseContact",
    maintenanceRequestId: "MaintenanceRequest",
    complianceDocumentId: "ComplianceDocument",
    uploadedById: "User",
  },
  Submission: { assetId: "Asset", submittedById: "User", reviewerId: "User" },
  AiReadingCall: { assetId: "Asset", attachmentId: "Attachment" },
  AiFieldMark: { submissionId: "Submission", attachmentId: "Attachment", markedById: "User" },
  ClassificationRule: { ownerId: "Owner" },
  ImportBatch: { createdById: "User" },
  ImportDuplicate: { batchId: "ImportBatch", resolvedById: "User" },
  AssetMonth: { assetId: "Asset", snapshotMonthId: "SnapshotMonth" },
  AssetShare: { assetId: "Asset", ownerId: "Owner" },
  Scenario: { assetId: "Asset", createdById: "User" },
  ShortTermPeriod: { assetId: "Asset", unitId: "Unit", createdById: "User" },
  Booking: { assetId: "Asset", unitId: "Unit", createdById: "User", batchId: "StatementBatch" },
  StatementBatch: { createdById: "User" },
  CalendarLink: { assetId: "Asset", unitId: "Unit", createdById: "User" },
  CalendarBlock: { assetId: "Asset", unitId: "Unit", linkId: "CalendarLink" },
  ScenarioChoice: { assetId: "Asset", ownerId: "Owner", scenarioId: "Scenario" },
};

/** JSON columns whose content is free-form and must not be checked for nested writes. */
const JSON_FIELDS = new Set([
  "unitPlans",
  "enteredValues",
  "suggestedValues",
  "condition",
  "before",
  "after",
  "columns",
  "values",
  "statuses",
  "result",
  "data",
]);

const NESTED_WRITE_KEYS = [
  "create",
  "createMany",
  "connect",
  "connectOrCreate",
  "upsert",
  "update",
  "updateMany",
  "delete",
  "deleteMany",
  "set",
  "disconnect",
];

const READ_OPS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
]);
const WHERE_WRITE_OPS = new Set([
  "update",
  "updateMany",
  "updateManyAndReturn",
  "delete",
  "deleteMany",
]);
const CREATE_OPS = new Set(["create", "createMany", "createManyAndReturn"]);

type Args = Record<string, unknown> & { where?: Record<string, unknown>; data?: unknown };
type Delegate = {
  findFirst(args: unknown): Promise<Record<string, unknown> | null>;
  findMany(args: unknown): Promise<Record<string, unknown>[]>;
};

function delegateName(model: string) {
  return model.charAt(0).toLowerCase() + model.slice(1);
}

function rootDelegate(model: string): Delegate {
  return (rootDb as unknown as Record<string, Delegate>)[delegateName(model)];
}

/** The full filter for a model: organization plus row scope. */
export function scopeFilter(model: string, user: UserContext): Record<string, unknown> {
  const parts: object[] = [];
  if (model === "Organization") parts.push({ id: user.organizationId });
  if (TENANT_MODELS.has(model)) parts.push({ organizationId: user.organizationId });
  const rows = rowScope(model, user);
  if (rows) parts.push(rows);
  return parts.length === 1 ? (parts[0] as Record<string, unknown>) : { AND: parts };
}

/** Adds the scope filter to a where clause. Works for unique and non-unique where. */
function withScope(where: Record<string, unknown> | undefined, filter: Record<string, unknown>) {
  const base = where ?? {};
  const existing = base.AND === undefined ? [] : Array.isArray(base.AND) ? base.AND : [base.AND];
  return { ...base, AND: [...existing, filter] };
}

function assertNoNestedWrites(model: string, data: Record<string, unknown>) {
  for (const [key, value] of Object.entries(data)) {
    if (JSON_FIELDS.has(key) || value === null || typeof value !== "object") continue;
    if (value instanceof Date || Prisma.Decimal.isDecimal(value) || Array.isArray(value)) continue;
    if (value instanceof Uint8Array) continue; // file bytes (a Bytes column)
    if (NESTED_WRITE_KEYS.some((k) => k in (value as object))) {
      throw new Error(
        `Nested write on ${model}.${key} is not allowed through the scoped client. Use the foreign key field.`,
      );
    }
  }
}

/** The only writes a tenant's maintenance link may make: a request and its photos. */
const LINK_WRITE_MODELS = new Set(["MaintenanceRequest", "Attachment"]);

/**
 * Tenant maintenance links (after-pilot item 1, decided 17 December 2026).
 * A tenant has no account: the unit's secret token is the only key. Finding
 * the unit by its token is the one read that crosses companies, so it is
 * done here with the base client and returns only what the form needs.
 */
export async function findTenantLink(token: string) {
  if (!TOKEN_PATTERN.test(token)) return null;
  return rootDb.unit.findFirst({
    where: { maintenanceToken: token },
    select: { id: true, code: true, assetId: true, organizationId: true },
  });
}

/**
 * A scoped client for a tenant's link: it sees only the link's property and
 * its company's lists (job types, name and logo), and may only add a
 * maintenance request and its photos. Every write is audited with no user.
 */
export function getTenantLinkDb(link: { organizationId: string; assetId: string }) {
  return getScopedDb({
    userId: "",
    organizationId: link.organizationId,
    // Read-only role as a base; the link's property replaces its scope.
    role: "OWNER",
    ownerId: null,
    agentId: null,
    linkAssetId: link.assetId,
  });
}

/**
 * Monthly snapshots (after-pilot item 10): freezing a month must cover the
 * whole company, whoever opens the app first after the month ends. This
 * client reads the whole company and may only add frozen months and their
 * rows (src/lib/snapshots). Its audit entries have no user.
 */
export function getSnapshotDb(organizationId: string) {
  return getScopedDb({
    userId: "",
    organizationId,
    role: "PORTFOLIO_MANAGER",
    ownerId: null,
    agentId: null,
    snapshotJob: true,
  });
}

/**
 * Calendar refresh (after-pilot item 14): links are downloaded every few
 * hours for the whole company, whoever opens the page first. This client
 * reads the whole company and may only record a download on a link and
 * replace the nights read from it. Those writes are not audited: they copy
 * what the app's calendar says. Adding and removing links goes through the
 * signed-in user's own client and is audited.
 */
export function getCalendarDb(organizationId: string) {
  return getScopedDb({
    userId: "",
    organizationId,
    role: "PORTFOLIO_MANAGER",
    ownerId: null,
    agentId: null,
    calendarJob: true,
  });
}

/** What the calendar refresh may write. */
const CALENDAR_JOB_WRITES: Record<string, Set<string>> = {
  CalendarLink: new Set(["updateMany"]),
  CalendarBlock: new Set(["createMany", "deleteMany"]),
};

export function getScopedDb(user: UserContext) {
  async function assertParentsVisible(model: string, data: Record<string, unknown>) {
    const keys = PARENT_KEYS[model];
    if (!keys) return;
    for (const [field, parentModel] of Object.entries(keys)) {
      const id = data[field];
      if (typeof id !== "string") continue;
      const found = await rootDelegate(parentModel).findFirst({
        where: { AND: [{ id }, scopeFilter(parentModel, user)] },
        select: { id: true },
      });
      if (!found) throw new AccessDeniedError(`${model}.${field} points outside your scope`);
    }
  }

  /**
   * A user limited to their own assets cannot create an asset outside that
   * scope, or move one out of it: an agent only for themself, an owner only
   * under their own owner record, a reviewer not at all.
   */
  function assertAssetStaysInScope(
    model: string,
    data: Record<string, unknown>,
    creating: boolean,
  ) {
    if (model !== "Asset" || ORG_WIDE_ROLES.includes(user.role)) return;
    const own: Record<string, [string, string | null]> = {
      AGENT: ["agentId", user.agentId],
      OWNER: ["ownerId", user.ownerId],
      REVIEWER: ["reviewerId", user.userId],
    };
    const rule = own[user.role];
    if (!rule) throw new AccessDeniedError("This role cannot write assets");
    const [field, value] = rule;
    if ((creating || field in data) && (value === null || data[field] !== value)) {
      throw new AccessDeniedError(`Asset.${field} must stay within your scope`);
    }
  }

  async function prepareCreateData(model: string, data: Record<string, unknown>) {
    assertNoNestedWrites(model, data);
    assertAssetStaysInScope(model, data, true);
    if (TENANT_MODELS.has(model)) {
      if (data.organizationId !== undefined && data.organizationId !== user.organizationId) {
        throw new AccessDeniedError("Cannot create a record in another organization");
      }
      data = { ...data, organizationId: user.organizationId };
    }
    await assertParentsVisible(model, data);
    return data;
  }

  async function prepareUpdateData(model: string, data: Record<string, unknown>) {
    assertNoNestedWrites(model, data);
    assertAssetStaysInScope(model, data, false);
    if ("organizationId" in data && data.organizationId !== user.organizationId) {
      throw new AccessDeniedError("Cannot move a record to another organization");
    }
    await assertParentsVisible(model, data);
    return data;
  }

  async function audit(
    model: string,
    action: "CREATE" | "UPDATE" | "DELETE",
    pairs: { before?: Record<string, unknown> | null; after?: Record<string, unknown> | null }[],
  ) {
    if (UNAUDITED_MODELS.has(model) || user.calendarJob || pairs.length === 0) return;
    await rootDb.auditLog.createMany({
      data: pairs.map((pair) => {
        const { before, after } = maskPersonal(
          model,
          withoutBytes(pair.before),
          withoutBytes(pair.after),
        );
        const row = after ?? before ?? {};
        return {
          organizationId: user.organizationId,
          // Empty for a tenant's maintenance link: there is no signed-in user.
          userId: user.userId || null,
          action,
          entity: model,
          entityId: String(row.id ?? row.assetId ?? ""),
          before: toJson(before),
          after: toJson(after),
        };
      }),
    });
  }

  const client = rootDb.$extends({
    name: "tenant-scope",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const a = (args ?? {}) as Args;

          if (BLOCKED_MODELS.has(model)) {
            throw new AccessDeniedError(`${model} is not available through the scoped client`);
          }
          const isWrite = !READ_OPS.has(operation);
          if (isWrite && (READ_ONLY_MODELS.has(model) || model === "Organization")) {
            if (!(model === "Organization" && operation === "update")) {
              throw new AccessDeniedError(`${model} cannot be changed here`);
            }
          }

          // A tenant's maintenance link only adds a request and its photos.
          if (
            isWrite &&
            user.linkAssetId &&
            !(LINK_WRITE_MODELS.has(model) && CREATE_OPS.has(operation))
          ) {
            throw new AccessDeniedError(`A tenant link cannot change ${model}`);
          }

          if (isWrite && SNAPSHOT_MODELS.has(model) !== Boolean(user.snapshotJob)) {
            throw new AccessDeniedError(
              user.snapshotJob
                ? `The snapshot job cannot change ${model}`
                : `${model} is written only by the snapshot job`,
            );
          }

          if (isWrite && user.calendarJob && !CALENDAR_JOB_WRITES[model]?.has(operation)) {
            throw new AccessDeniedError(`The calendar refresh cannot change ${model}`);
          }

          if (NO_DELETE_MODELS.has(model) && operation.startsWith("delete")) {
            throw new AccessDeniedError(`${model} records are not deleted`);
          }

          const filter = scopeFilter(model, user);

          if (READ_OPS.has(operation)) {
            return query({ ...a, where: withScope(a.where, filter) } as typeof args);
          }

          if (CREATE_OPS.has(operation)) {
            const rows = Array.isArray(a.data) ? a.data : [a.data];
            const prepared = await Promise.all(
              rows.map((d) => prepareCreateData(model, d as Record<string, unknown>)),
            );
            const result = await query({
              ...a,
              data: Array.isArray(a.data) ? prepared : prepared[0],
            } as typeof args);
            if (operation === "create") {
              // What was written plus what came back: a create that selects
              // only the id still records every value in the audit log.
              await audit(model, "CREATE", [
                { after: { ...prepared[0], ...(result as Record<string, unknown>) } },
              ]);
            } else {
              await audit(
                model,
                "CREATE",
                prepared.map((after) => ({ after })),
              );
            }
            return result;
          }

          if (WHERE_WRITE_OPS.has(operation)) {
            const where = withScope(a.where, filter);
            const data =
              a.data === undefined
                ? undefined
                : await prepareUpdateData(model, a.data as Record<string, unknown>);
            const before = await rootDelegate(model).findMany({ where });
            if ((operation === "update" || operation === "delete") && before.length === 0) {
              // Same error whether the row does not exist or is out of scope.
              throw new AccessDeniedError(`${model} not found or not permitted`);
            }
            const result = await query({ ...a, where, ...(data ? { data } : {}) } as typeof args);
            if (operation.startsWith("delete")) {
              await audit(
                model,
                "DELETE",
                before.map((b) => ({ before: b })),
              );
            } else if (before.length > 0) {
              const ids = before.map((b) => b.id ?? b.assetId);
              const key = before[0] && "id" in before[0] ? "id" : "assetId";
              const after = await rootDelegate(model).findMany({ where: { [key]: { in: ids } } });
              const byId = new Map(after.map((r) => [r[key], r]));
              await audit(
                model,
                "UPDATE",
                before.map((b) => ({ before: b, after: byId.get(b[key]) ?? null })),
              );
            }
            return result;
          }

          if (operation === "upsert") {
            const where = withScope(a.where, filter);
            const existing = await rootDelegate(model).findFirst({ where });
            // Prisma validates both halves of an upsert, so both are prepared.
            const create = await prepareCreateData(model, a.create as Record<string, unknown>);
            if (existing) {
              const update = await prepareUpdateData(model, a.update as Record<string, unknown>);
              const result = await query({ ...a, where, create, update } as typeof args);
              await audit(model, "UPDATE", [
                { before: existing, after: result as Record<string, unknown> },
              ]);
              return result;
            }
            const result = await query({ ...a, where, create } as typeof args);
            await audit(model, "CREATE", [{ after: result as Record<string, unknown> }]);
            return result;
          }

          throw new Error(`Operation ${operation} is not supported by the scoped client`);
        },
      },
    },
  });

  return client;
}

export type ScopedDb = ReturnType<typeof getScopedDb>;

/**
 * Which of these asset codes are already used anywhere in the user's
 * organization, including assets outside the user's own scope.
 *
 * Codes are unique per organization, so an agent importing a file must learn
 * that a code is taken even when the asset belongs to another agent; the row
 * then goes to the portfolio manager's duplicates list. Only the codes are
 * returned, never the assets.
 */
export async function takenAssetCodes(user: UserContext, codes: string[]): Promise<Set<string>> {
  if (codes.length === 0) return new Set();
  const rows = await rootDb.asset.findMany({
    where: { organizationId: user.organizationId, code: { in: codes, mode: "insensitive" } },
    select: { code: true },
  });
  return new Set(rows.map((r) => r.code));
}

/**
 * Names of the people who hold these properties (the lead owner and the
 * co-owners), by owner id, for properties the user can see.
 *
 * A co-owner signed in as an owner sees the whole shared property and the
 * other holders' names and shares (decided 19 December 2026), but their Owner
 * scope stays their own record, so phone numbers and other owners' lists stay
 * out of reach. This reads the names only, and only for properties the
 * scoped client returns.
 */
export async function holderNames(
  user: UserContext,
  assetIds: string[],
): Promise<Map<string, string>> {
  if (assetIds.length === 0) return new Map();
  const db = getScopedDb(user);
  const assets = await db.asset.findMany({
    where: { id: { in: assetIds } },
    select: { id: true, ownerId: true },
  });
  if (assets.length === 0) return new Map();
  const shares = await db.assetShare.findMany({
    where: { assetId: { in: assets.map((a) => a.id) } },
    select: { ownerId: true },
  });
  const ids = [...new Set([...assets.map((a) => a.ownerId), ...shares.map((s) => s.ownerId)])];
  const owners = await rootDb.owner.findMany({
    where: { organizationId: user.organizationId, id: { in: ids } },
    select: { id: true, name: true },
  });
  return new Map(owners.map((o) => [o.id, o.name]));
}
