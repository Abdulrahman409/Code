import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";

/** GET /api/assets: assets in the caller's scope. */
export const GET = protectedRoute("assets.list", "asset:read", async ({ db }) => {
  const assets = await db.asset.findMany({
    orderBy: { code: "asc" },
    select: { id: true, code: true, type: true, district: true, reviewStatus: true },
  });
  return NextResponse.json({ assets });
});
