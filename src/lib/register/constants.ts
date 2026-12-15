/** The fixed technical condition scale (decided 15 December 2026). */
export const TECHNICAL_CONDITIONS = ["GOOD", "FAIR", "POOR"] as const;
export type TechnicalConditionValue = (typeof TECHNICAL_CONDITIONS)[number];
