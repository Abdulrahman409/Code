/**
 * The phone form's fields per asset type, in display order. Safe to use in
 * the browser: names and input kinds only. The server checks every value
 * with the same rules as the register forms (src/lib/register/schemas.ts).
 * Labels come from the "assetForm" messages.
 */

export type { AssetTypeName } from "@/lib/register/constants";
import type { AssetTypeName } from "@/lib/register/constants";

export type FieldKind =
  "text" | "code" | "integer" | "decimal" | "yesNo" | "condition" | "priority" | "city";

export type FieldDef = { name: string; label: string; kind: FieldKind };

const COMMON: FieldDef[] = [
  { name: "code", label: "assetForm.code", kind: "code" },
  { name: "deedNumber", label: "assetForm.deedNumber", kind: "code" },
  { name: "city", label: "assetForm.city", kind: "city" },
  { name: "district", label: "assetForm.district", kind: "text" },
  { name: "areaSqm", label: "assetForm.areaSqm", kind: "decimal" },
  { name: "technicalCondition", label: "assetForm.technicalCondition", kind: "condition" },
  { name: "underDispute", label: "assetForm.underDispute", kind: "yesNo" },
  { name: "disputeNote", label: "assetForm.disputeNote", kind: "text" },
];

const BY_TYPE: Record<AssetTypeName, FieldDef[]> = {
  LAND: [
    { name: "use", label: "assetForm.land.use", kind: "text" },
    { name: "insideUrbanBoundary", label: "assetForm.land.insideUrbanBoundary", kind: "yesNo" },
    { name: "priorityCategory", label: "assetForm.land.priorityCategory", kind: "priority" },
    { name: "estimatedValue", label: "assetForm.land.estimatedValue", kind: "decimal" },
    { name: "pricePerSqm", label: "assetForm.land.pricePerSqm", kind: "decimal" },
    { name: "fencing", label: "assetForm.land.fencing", kind: "text" },
    { name: "encroachments", label: "assetForm.land.encroachments", kind: "text" },
  ],
  WAREHOUSE: [
    { name: "numberOfUnits", label: "assetForm.warehouse.numberOfUnits", kind: "integer" },
    { name: "leasableAreaSqm", label: "assetForm.warehouse.leasableAreaSqm", kind: "decimal" },
    { name: "services", label: "assetForm.warehouse.services", kind: "text" },
    { name: "marketValue", label: "assetForm.warehouse.marketValue", kind: "decimal" },
  ],
  BUILDING: [
    { name: "floors", label: "assetForm.building.floors", kind: "integer" },
    { name: "unitsCount", label: "assetForm.building.unitsCount", kind: "integer" },
    { name: "yearBuilt", label: "assetForm.building.yearBuilt", kind: "integer" },
    { name: "hvacSystem", label: "assetForm.building.hvacSystem", kind: "text" },
    { name: "lifts", label: "assetForm.building.lifts", kind: "text" },
    { name: "fireSystems", label: "assetForm.building.fireSystems", kind: "text" },
    { name: "marketValue", label: "assetForm.building.marketValue", kind: "decimal" },
  ],
  REST_HOUSE: [{ name: "marketValue", label: "assetForm.restHouse.marketValue", kind: "decimal" }],
};

/** Every field for an asset of this type. Latitude and longitude come from the location button. */
export function phoneFields(type: AssetTypeName): FieldDef[] {
  return [...COMMON, ...BY_TYPE[type]];
}

export const FILE_KINDS = ["DEED", "LEASE", "PHOTO", "OTHER"] as const;
export type FileKind = (typeof FILE_KINDS)[number];
