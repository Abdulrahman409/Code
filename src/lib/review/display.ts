import { MASKED, MASKED_CHANGED } from "@/lib/db/scoped";
import { formatSar } from "@/lib/leases/format";

/**
 * Turns audit log entries into labels and values a reviewer can read.
 * Labels reuse the form labels, so the review screen says "Deed number"
 * where the form says "Deed number".
 */

type Translate = {
  (key: string): string;
  has(key: string): boolean;
};

/** Where each entity's field labels live in the message files. */
const LABEL_PREFIX: Record<string, string> = {
  Asset: "assetForm",
  LandDetails: "assetForm.land",
  WarehouseDetails: "assetForm.warehouse",
  BuildingDetails: "assetForm.building",
  RestHouseDetails: "assetForm.restHouse",
  AssetShare: "shares",
  Unit: "unitForm",
  Lease: "leases",
  Payment: "leases",
  Attachment: "attachments",
  Expense: "expenses",
  MaintenanceRequest: "maintenance",
  ComplianceDocument: "compliance",
  ArrearsCase: "cases",
  CaseContact: "cases",
};

/** Columns whose names differ from their form labels. */
const ALIAS: Record<string, string> = {
  ownerId: "owner",
  agentId: "agent",
  reviewerId: "reviewer",
  uploadedById: "uploadedBy",
  fileName: "file",
  sizeBytes: "size",
};

/** Columns whose form label differs on one kind of record only. */
const ENTITY_ALIAS: Record<string, Record<string, string>> = {
  MaintenanceRequest: {
    jobTypeId: "jobType",
    contractorId: "contractor",
    status: "status",
    acceptedAt: "acceptedOn",
    approvedAt: "approvedOn",
    sentAt: "sentOn",
    doneAt: "doneOn",
  },
  ComplianceDocument: { documentTypeId: "type", renewalAppliedAt: "appliedAt" },
  ArrearsCase: { closedAt: "closedOn" },
  CaseContact: { type: "contactType", date: "contactDate" },
};

/** Columns that hold a user id. */
const USER_FIELDS = new Set([
  "reviewerId",
  "approvedById",
  "submittedById",
  "returnedById",
  "uploadedById",
  "createdById",
  "acceptedById",
  "cancelledById",
  "openedById",
  "closedById",
]);
/** Columns that hold a moment in time rather than a calendar day. */
const TIME_FIELDS = new Set([
  "approvedAt",
  "submittedAt",
  "returnedAt",
  "uploadedAt",
  "acceptedAt",
  "sentAt",
  "visitedAt",
  "doneAt",
  "cancelledAt",
  "closedAt",
  "replacedAt",
]);
/** Columns that hold an amount of money in riyals. */
const MONEY_FIELDS = new Set([
  "annualRent",
  "amountDue",
  "amountCollected",
  "amount",
  "purchasePrice",
  "estimatedCost",
  "agreedPrice",
  "finalCost",
]);
/** Columns that hold the id of a contractor, job type or document type. */
const REF_FIELDS = new Set(["contractorId", "jobTypeId", "documentTypeId"]);

export function fieldLabel(t: Translate, entity: string, field: string): string {
  const name = ENTITY_ALIAS[entity]?.[field] ?? ALIAS[field] ?? field;
  for (const key of [`${LABEL_PREFIX[entity]}.${name}`, `review.fields.${field}`]) {
    if (t.has(key)) return t(key);
  }
  return field;
}

/** Message keys for the values of each enum column, by entity. */
function enumKey(entity: string, field: string): string | null {
  if (entity === "Expense" && field === "type") return "expenses.types";
  if (entity === "CaseContact" && field === "type") return "cases.contactTypes";
  if (entity === "MaintenanceRequest" && field === "status") return "maintenance.statuses";
  if (entity === "MaintenanceRequest" && field === "source") return "activity.sources";
  if (field === "stage") return "cases.stages";
  if (field === "closeReason") return "cases.reasons";
  if (field === "type") return entity === "Unit" ? "unitForm.types" : "assets.types";
  if (field === "technicalCondition") return "assetForm.technicalConditions";
  if (field === "occupancy") return "unitForm.occupancyValues";
  if (field === "paymentFrequency") return "leases.frequencies";
  if (field === "reviewStatus") return "assets.reviewStatus";
  if (entity === "Attachment" && field === "kind") return "attachments.kinds";
  return null;
}

export type Names = {
  owners: Map<string, string>;
  agents: Map<string, string>;
  users: Map<string, string>;
  /** Each user's role, for "Name (Role)". */
  roles?: Map<string, string>;
  /** Contractors, job types and document types, by id. */
  refs?: Map<string, string>;
  /** Formats a moment in Riyadh time, in the page's language. */
  dateTime: (d: Date) => string;
  /** The page's language, for amounts of money. */
  locale?: string;
};

export function fieldValue(
  t: Translate,
  names: Names,
  entity: string,
  field: string,
  value: unknown,
): string {
  if (value === null || value === undefined || value === "") return "—";
  if (value === MASKED) return t("review.hidden");
  if (value === MASKED_CHANGED) return t("review.hiddenChanged");
  if (typeof value === "boolean") return t(value ? "assetForm.yes" : "assetForm.no");
  if (field === "ownerId") return names.owners.get(String(value)) ?? "—";
  if (field === "agentId") return names.agents.get(String(value)) ?? "—";
  if (USER_FIELDS.has(field)) return names.users.get(String(value)) ?? "—";
  if (REF_FIELDS.has(field)) return names.refs?.get(String(value)) ?? "—";
  if (TIME_FIELDS.has(field) && typeof value === "string") return names.dateTime(new Date(value));
  if (MONEY_FIELDS.has(field) && names.locale && /^-?\d+(\.\d+)?$/.test(String(value))) {
    // Decimal columns arrive as text, e.g. "48000" or "48000.5".
    return formatSar(Math.round(Number(value) * 100), names.locale);
  }
  if (field === "importBatchId") return t("review.fromImport");
  const prefix = enumKey(entity, field);
  if (prefix && t.has(`${prefix}.${value}`)) return t(`${prefix}.${value}`);
  // Dates are stored as midnight UTC: show the calendar day.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/.test(value)) {
    return value.slice(0, 10);
  }
  return String(value);
}

/** The ids an entry list refers to, so their names can be read in one go. */
export function referencedIds(
  changes: { fields: { field: string; before: unknown; after: unknown }[] }[],
) {
  const ids = {
    owners: new Set<string>(),
    agents: new Set<string>(),
    users: new Set<string>(),
    refs: new Set<string>(),
  };
  for (const c of changes) {
    for (const f of c.fields) {
      for (const v of [f.before, f.after]) {
        if (typeof v !== "string") continue;
        if (f.field === "ownerId") ids.owners.add(v);
        if (f.field === "agentId") ids.agents.add(v);
        if (USER_FIELDS.has(f.field)) ids.users.add(v);
        if (REF_FIELDS.has(f.field)) ids.refs.add(v);
      }
    }
  }
  return ids;
}
