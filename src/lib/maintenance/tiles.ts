import type { TenantCategory } from "@/generated/prisma/enums";
import type { IconName } from "@/components/icons";

export type { TenantCategory };

/**
 * The six tiles on the tenant's report page (design gaps D18, decided
 * 19 December 2026), in the order they show in the 2 x 3 grid. The list is
 * fixed; each company maps every tile to one of its job types.
 */
export const TENANT_CATEGORIES = [
  "ELECTRICAL",
  "PLUMBING",
  "AC",
  "STRUCTURAL",
  "CLEANING",
  "OTHER",
] as const satisfies readonly TenantCategory[];

export const TILE_ICONS: Record<TenantCategory, IconName> = {
  ELECTRICAL: "bolt",
  PLUMBING: "droplet",
  AC: "snowflake",
  STRUCTURAL: "door",
  CLEANING: "sparkle",
  OTHER: "dots",
};
