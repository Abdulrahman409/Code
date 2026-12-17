/** Fixed lists decided 15 December 2026. */
export const OWNER_TYPES = ["INDIVIDUAL", "COMPANY", "GOVERNMENT"] as const;
export const AGENT_RELATIONSHIPS = ["EMPLOYEE", "BROKER", "CONTRACTOR"] as const;

/** The fixed technical condition scale (decided 15 December 2026). */
export const TECHNICAL_CONDITIONS = ["GOOD", "FAIR", "POOR"] as const;
export type TechnicalConditionValue = (typeof TECHNICAL_CONDITIONS)[number];

/** Asset types in display order. A rest house was added on 16 December 2026. */
export const ASSET_TYPES = ["LAND", "WAREHOUSE", "BUILDING", "REST_HOUSE"] as const;
export type AssetTypeName = (typeof ASSET_TYPES)[number];

/**
 * How types are grouped on screens (decided 17 December 2026): a rest house
 * is shown and counted under buildings. Only the display groups them; a rest
 * house keeps its own type, its single unit and pays no fee.
 */
export const TYPE_GROUPS = ["LAND", "WAREHOUSE", "BUILDING"] as const;
export type TypeGroup = (typeof TYPE_GROUPS)[number];

export function typeGroup(type: AssetTypeName): TypeGroup {
  return type === "REST_HOUSE" ? "BUILDING" : type;
}

/** Counts per display group, with the rest houses inside buildings kept apart. */
export function groupCounts(byType: Record<AssetTypeName, number>) {
  return {
    LAND: byType.LAND,
    WAREHOUSE: byType.WAREHOUSE,
    BUILDING: byType.BUILDING + byType.REST_HOUSE,
    restHouses: byType.REST_HOUSE,
  };
}

/** Message key for a type in a type picker: a rest house reads as a kind of building. */
export function typeOptionKey(type: AssetTypeName): string {
  return type === "REST_HOUSE" ? "assets.restHouseOption" : `assets.types.${type}`;
}
