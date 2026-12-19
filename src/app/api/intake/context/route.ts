import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { toFormValues } from "@/lib/register/format";
import { priorityCategories } from "@/lib/register/queries";

/**
 * GET /api/intake/context: what the phone form needs to work offline. The
 * user's assets with their current values (shown as hints; a blank field
 * keeps them), the owners a new asset can be filed under, and the priority
 * categories from the fee settings. Only data in the user's scope.
 */
export const GET = protectedRoute("intake.context", "intake:submit", async ({ db, user }) => {
  const assets = await db.asset.findMany({
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      type: true,
      city: true,
      district: true,
      deedNumber: true,
      areaSqm: true,
      technicalCondition: true,
      reviewStatus: true,
      ownerId: true,
    },
  });
  const ids = assets.map((a) => a.id);
  const [land, warehouse, building, restHouse, owners, categories] = await Promise.all([
    db.landDetails.findMany({ where: { assetId: { in: ids } } }),
    db.warehouseDetails.findMany({ where: { assetId: { in: ids } } }),
    db.buildingDetails.findMany({ where: { assetId: { in: ids } } }),
    db.restHouseDetails.findMany({ where: { assetId: { in: ids } } }),
    can(user.role, "asset:create")
      ? db.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } })
      : [],
    priorityCategories(db),
  ]);
  const details = new Map(
    [...land, ...warehouse, ...building, ...restHouse].map((d) => [
      d.assetId,
      d as Record<string, unknown>,
    ]),
  );
  return NextResponse.json(
    {
      userId: user.userId,
      fetchedAt: new Date().toISOString(),
      assets: assets.map((a) => {
        const { id, code, type, reviewStatus, ownerId, ...rest } = a;
        const values = toFormValues(rest, details.get(id) ?? null);
        delete values.assetId;
        delete values.organizationId;
        return { id, code, type, reviewStatus, ownerId, values: { code, ...values } };
      }),
      owners,
      priorityCategories: categories,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
