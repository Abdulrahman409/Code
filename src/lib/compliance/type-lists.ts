/** Plain lists shared by the server and the browser forms. */

export const ASSET_TYPES = ["BUILDING", "WAREHOUSE", "REST_HOUSE", "LAND"] as const;
/** The rest house's built-in unit is not offered: property-level types cover it. */
export const UNIT_TYPES = ["SHOP", "OFFICE", "APARTMENT", "SUB_WAREHOUSE", "OTHER"] as const;

export type DocumentTypeRow = {
  id: string;
  name: string;
  level: "PROPERTY" | "UNIT";
  expires: boolean;
  leadDays: number;
  defaultAuthority: string | null;
  requiredAssetTypes: string[];
  requiredUnitTypes: string[];
  active: boolean;
  sortOrder: number;
};
