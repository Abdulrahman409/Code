/** Fixed lists decided 15 December 2026. */
export const OWNER_TYPES = ["INDIVIDUAL", "COMPANY", "GOVERNMENT"] as const;
export const AGENT_RELATIONSHIPS = ["EMPLOYEE", "BROKER", "CONTRACTOR"] as const;

/** The fixed technical condition scale (decided 15 December 2026). */
export const TECHNICAL_CONDITIONS = ["GOOD", "FAIR", "POOR"] as const;
export type TechnicalConditionValue = (typeof TECHNICAL_CONDITIONS)[number];

/** Asset types in display order. A rest house was added on 16 December 2026. */
export const ASSET_TYPES = ["LAND", "WAREHOUSE", "BUILDING", "REST_HOUSE"] as const;
export type AssetTypeName = (typeof ASSET_TYPES)[number];
