import { MASKED, MASKED_CHANGED } from "@/lib/db/scoped";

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
  Unit: "unitForm",
  Lease: "leases",
  Payment: "leases",
  Attachment: "attachments",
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

/** Columns that hold a user id. */
const USER_FIELDS = new Set([
  "reviewerId",
  "approvedById",
  "submittedById",
  "returnedById",
  "uploadedById",
]);
/** Columns that hold a moment in time rather than a calendar day. */
const TIME_FIELDS = new Set(["approvedAt", "submittedAt", "returnedAt", "uploadedAt"]);

export function fieldLabel(t: Translate, entity: string, field: string): string {
  const name = ALIAS[field] ?? field;
  for (const key of [`${LABEL_PREFIX[entity]}.${name}`, `review.fields.${field}`]) {
    if (t.has(key)) return t(key);
  }
  return field;
}

/** Message keys for the values of each enum column, by entity. */
function enumKey(entity: string, field: string): string | null {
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
  /** Formats a moment in Riyadh time, in the page's language. */
  dateTime: (d: Date) => string;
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
  if (TIME_FIELDS.has(field) && typeof value === "string") return names.dateTime(new Date(value));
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
  const ids = { owners: new Set<string>(), agents: new Set<string>(), users: new Set<string>() };
  for (const c of changes) {
    for (const f of c.fields) {
      for (const v of [f.before, f.after]) {
        if (typeof v !== "string") continue;
        if (f.field === "ownerId") ids.owners.add(v);
        if (f.field === "agentId") ids.agents.add(v);
        if (USER_FIELDS.has(f.field)) ids.users.add(v);
      }
    }
  }
  return ids;
}
