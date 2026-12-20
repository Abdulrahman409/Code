"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { can } from "@/lib/authz/permissions";
import { protectedAction } from "@/lib/authz/guard";
import { InputError } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { createAssetDetails, upsertAssetDetails } from "@/lib/register/details";
import { priorityCategories } from "@/lib/register/queries";
import { assertMayEdit, statusAfterChange } from "@/lib/review/status";
import { saveShares } from "@/lib/shares/service";
import { z } from "zod";
import {
  createAssetSchema,
  ownerSchema,
  splitAsset,
  unitSchema,
  updateAssetSchema,
  WHOLE_PROPERTY_UNIT,
} from "@/lib/register/schemas";

/**
 * Register actions: owners, assets and units.
 *
 * Every change made here puts the asset back to "Draft", except a correction
 * during review, which keeps it waiting for review (src/lib/review/status.ts).
 * Until an asset is approved it does not count in the owner's figures (FR-05).
 */

/** Turns a duplicate code from the database into a form error. */
async function uniqueCode<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new InputError({ code: "duplicate" });
    }
    throw err;
  }
}

/**
 * The priority category must exist in the city's fee settings (item 13),
 * never a value made up in the form.
 */
async function checkPriorityCategory(db: ScopedDb, category: unknown, city: string) {
  if (category === null || category === undefined) return;
  const allowed = (await priorityCategories(db))[city] ?? [];
  if (!allowed.includes(category as number)) throw new InputError({ priorityCategory: "invalid" });
}

// ---------------------------------------------------------------------------
// Owner
// ---------------------------------------------------------------------------

export const createOwnerAction = protectedAction(
  "createOwner",
  "owner:manage",
  ownerSchema,
  async ({ db, input }) => {
    await db.owner.create({ data: input as Prisma.OwnerUncheckedCreateInput });
    revalidatePath("/assets");
    redirect("/assets");
  },
);

// ---------------------------------------------------------------------------
// Asset
// ---------------------------------------------------------------------------

export const createAssetAction = protectedAction(
  "createAsset",
  "asset:create",
  createAssetSchema,
  async ({ db, user, input }) => {
    const { common, details } = splitAsset(input);
    if (input.type === "LAND")
      await checkPriorityCategory(db, details.priorityCategory, common.city);

    // Only the portfolio manager chooses the agent and reviewer. An asset an
    // agent creates is assigned to that agent; whatever the form sent is ignored.
    const assignment = can(user.role, "asset:assign")
      ? { agentId: input.agentId, reviewerId: input.reviewerId }
      : { agentId: user.agentId, reviewerId: null };

    const asset = await uniqueCode(() =>
      db.asset.create({
        data: {
          ...common,
          type: input.type,
          ownerId: input.ownerId,
          ...assignment,
          reviewStatus: "DRAFT",
        } as Prisma.AssetUncheckedCreateInput,
      }),
    );
    await createAssetDetails(db, asset.id, input.type, details);

    revalidatePath("/assets");
    redirect(`/assets/${asset.id}`);
  },
);

export const updateAssetAction = protectedAction(
  "updateAsset",
  "asset:write",
  updateAssetSchema,
  async ({ db, user, input }) => {
    // Scoped lookup: assets outside the user's scope are not found.
    const existing = await db.asset.findFirst({
      where: { id: input.assetId },
      select: { id: true, type: true, reviewStatus: true },
    });
    if (!existing) throw new InputError({ _form: "notFound" });
    assertMayEdit(user, existing.reviewStatus);
    if (existing.type !== input.type) throw new InputError({ type: "typeLocked" });

    const { common, details } = splitAsset(input);
    if (input.type === "LAND")
      await checkPriorityCategory(db, details.priorityCategory, common.city);

    await uniqueCode(() =>
      db.asset.update({
        where: { id: existing.id },
        data: { ...common, ...statusAfterChange(user, existing.reviewStatus) },
      }),
    );
    await upsertAssetDetails(db, existing.id, input.type, details);

    revalidatePath(`/assets/${existing.id}`);
    redirect(`/assets/${existing.id}`);
  },
);

// ---------------------------------------------------------------------------
// Unit
// ---------------------------------------------------------------------------

export const saveUnitAction = protectedAction(
  "saveUnit",
  "asset:write",
  unitSchema,
  async ({ db, user, input }) => {
    const asset = await db.asset.findFirst({
      where: { id: input.assetId },
      select: { id: true, type: true, reviewStatus: true },
    });
    if (!asset) throw new InputError({ _form: "notFound" });
    assertMayEdit(user, asset.reviewStatus);
    // Land has no units (FR-02).
    if (asset.type === "LAND") throw new InputError({ _form: "landHasNoUnits" });
    // A rest house has only its built-in unit: it can be edited, not added to.
    const restHouse = asset.type === "REST_HOUSE";
    if (restHouse && !input.unitId) throw new InputError({ _form: "restHouseOneUnit" });
    if (!restHouse && input.type === WHOLE_PROPERTY_UNIT.type) {
      throw new InputError({ type: "invalid" });
    }

    const data = {
      code: restHouse ? WHOLE_PROPERTY_UNIT.code : input.code,
      type: restHouse ? WHOLE_PROPERTY_UNIT.type : input.type,
      areaSqm: input.areaSqm,
      occupancy: input.occupancy,
      vacancyStartDate:
        input.occupancy === "VACANT" && input.vacancyStartDate
          ? new Date(input.vacancyStartDate)
          : null,
    };

    await uniqueCode(async () => {
      if (input.unitId) {
        // The where clause ties the unit to this asset, inside the user's scope.
        const unit = await db.unit.findFirst({
          where: { id: input.unitId, assetId: asset.id },
          select: { id: true },
        });
        if (!unit) throw new InputError({ _form: "notFound" });
        await db.unit.update({ where: { id: unit.id }, data });
      } else {
        await db.unit.create({
          data: { ...data, assetId: asset.id } as Prisma.UnitUncheckedCreateInput,
        });
      }
    });
    const status = statusAfterChange(user, asset.reviewStatus);
    if (Object.keys(status).length > 0) {
      await db.asset.update({ where: { id: asset.id }, data: status });
    }

    revalidatePath(`/assets/${asset.id}`);
    redirect(`/assets/${asset.id}`);
  },
);

// ---------------------------------------------------------------------------
// Co-owners (decided 19 December 2026)
// ---------------------------------------------------------------------------

/** The rows are numbered fields (owner_0, parts_0, ...), read by parseShares. */
const sharesSchema = z.object({ assetId: z.string().min(1).max(64) }).catchall(z.string());

export const saveSharesAction = protectedAction(
  "saveShares",
  "asset:shares",
  sharesSchema,
  async ({ db, user, input }) => {
    const assetId = await saveShares(db, user, input.assetId, input);
    revalidatePath(`/assets/${assetId}`);
    redirect(`/assets/${assetId}`);
  },
);
