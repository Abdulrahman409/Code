import { daysBetween, type DateText } from "@/lib/leases/dates";

/**
 * Compliance rules (after-pilot item 5, decided 18 December 2026).
 *
 * - A document is valid through its expiry day and expired from the next
 *   day, in Riyadh time.
 * - It is due soon when it expires within its type's lead days.
 * - A type that does not expire is valid once recorded and never alerts.
 * - A property or unit of a type that must hold a document, with no current
 *   record of it, is missing. Only approved properties are checked, so the
 *   census does not fill the list. A current record that has expired shows
 *   as expired, not as missing.
 * - Renewing adds a new record; the old one is replaced and no longer counts.
 */

export type DocumentState = "VALID" | "DUE_SOON" | "EXPIRED";
export type AlertKind = "EXPIRED" | "MISSING" | "DUE_SOON";

export type TypeRule = {
  id: string;
  level: "PROPERTY" | "UNIT";
  expires: boolean;
  leadDays: number;
  requiredAssetTypes: readonly string[];
  requiredUnitTypes: readonly string[];
  active: boolean;
};

/**
 * The state of one current document on a given day. daysLeft is negative
 * once expired, and null when the type does not expire. An expiring type
 * with no expiry date (a type switched to expiring after records were kept)
 * is due soon, so someone adds the date.
 */
export function documentState(
  type: Pick<TypeRule, "expires" | "leadDays">,
  expiryDate: DateText | null,
  today: DateText,
): { state: DocumentState; daysLeft: number | null } {
  if (!type.expires) return { state: "VALID", daysLeft: null };
  if (!expiryDate) return { state: "DUE_SOON", daysLeft: null };
  const daysLeft = daysBetween(today, expiryDate);
  if (daysLeft < 0) return { state: "EXPIRED", daysLeft };
  if (daysLeft <= type.leadDays) return { state: "DUE_SOON", daysLeft };
  return { state: "VALID", daysLeft };
}

/** Whether a property type (property-level) or unit type (unit-level) must hold this type. */
export function isRequired(
  type: Pick<TypeRule, "level" | "requiredAssetTypes" | "requiredUnitTypes" | "active">,
  target: { assetType: string } | { unitType: string },
) {
  if (!type.active) return false;
  if (type.level === "PROPERTY") {
    return "assetType" in target && type.requiredAssetTypes.includes(target.assetType);
  }
  return "unitType" in target && type.requiredUnitTypes.includes(target.unitType);
}

export const holdingKey = (typeId: string, assetId: string, unitId: string | null) =>
  `${typeId}:${assetId}:${unitId ?? ""}`;

export type MissingItem = { typeId: string; assetId: string; unitId: string | null };

/**
 * Required documents with no current record. `held` has holdingKey() for
 * every current (not replaced) record, whatever its state.
 */
export function findMissing(
  types: readonly TypeRule[],
  assets: readonly {
    id: string;
    type: string;
    approved: boolean;
    units: readonly { id: string; type: string }[];
  }[],
  held: ReadonlySet<string>,
): MissingItem[] {
  const out: MissingItem[] = [];
  for (const asset of assets) {
    if (!asset.approved) continue;
    for (const type of types) {
      if (type.level === "PROPERTY") {
        if (
          isRequired(type, { assetType: asset.type }) &&
          !held.has(holdingKey(type.id, asset.id, null))
        ) {
          out.push({ typeId: type.id, assetId: asset.id, unitId: null });
        }
        continue;
      }
      for (const unit of asset.units) {
        if (
          isRequired(type, { unitType: unit.type }) &&
          !held.has(holdingKey(type.id, asset.id, unit.id))
        ) {
          out.push({ typeId: type.id, assetId: asset.id, unitId: unit.id });
        }
      }
    }
  }
  return out;
}

const RANK: Record<AlertKind, number> = { EXPIRED: 0, MISSING: 1, DUE_SOON: 2 };

/**
 * Worst first: expired (longest overdue first), then missing, then due soon
 * (soonest first). A due-soon document with no date comes first among those.
 */
export function compareAlerts(
  a: { kind: AlertKind; daysLeft: number | null },
  b: { kind: AlertKind; daysLeft: number | null },
) {
  return (
    RANK[a.kind] - RANK[b.kind] ||
    (a.daysLeft ?? Number.NEGATIVE_INFINITY) - (b.daysLeft ?? Number.NEGATIVE_INFINITY)
  );
}

/** Lead days a manager may set: none to two years. */
export const MAX_LEAD_DAYS = 730;
