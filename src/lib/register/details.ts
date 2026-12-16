import type { Prisma } from "@/generated/prisma/client";
import type { ScopedDb } from "@/lib/db/scoped";
import { WHOLE_PROPERTY_UNIT, type ASSET_TYPES } from "./schemas";

type AssetType = (typeof ASSET_TYPES)[number];

/**
 * Creates the type's detail row for a new asset. A rest house also gets its
 * one built-in unit, so it can be leased as a whole (decided 16 December 2026).
 * Used by the register form, the import and phone intake alike.
 */
export async function createAssetDetails(
  db: ScopedDb,
  assetId: string,
  type: AssetType,
  details: Record<string, unknown>,
) {
  const data = { assetId, ...details } as never;
  if (type === "LAND") await db.landDetails.create({ data });
  if (type === "WAREHOUSE") await db.warehouseDetails.create({ data });
  if (type === "BUILDING") await db.buildingDetails.create({ data });
  if (type === "REST_HOUSE") {
    await db.restHouseDetails.create({ data });
    await db.unit.create({
      data: { assetId, ...WHOLE_PROPERTY_UNIT } as Prisma.UnitUncheckedCreateInput,
    });
  }
}

/** Creates or updates the type's detail row of an existing asset. */
export async function upsertAssetDetails(
  db: ScopedDb,
  assetId: string,
  type: AssetType,
  details: Record<string, unknown>,
) {
  const args = { where: { assetId }, create: { assetId, ...details }, update: details } as never;
  if (type === "LAND") await db.landDetails.upsert(args);
  if (type === "WAREHOUSE") await db.warehouseDetails.upsert(args);
  if (type === "BUILDING") await db.buildingDetails.upsert(args);
  if (type === "REST_HOUSE") await db.restHouseDetails.upsert(args);
}
