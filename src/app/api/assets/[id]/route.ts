import { NextResponse } from "next/server";
import { deny, protectedRoute } from "@/lib/authz/guard";

/** GET /api/assets/:id. 403 if the asset is outside the caller's scope or does not exist. */
export const GET = protectedRoute<{ id: string }>(
  "assets.get",
  "asset:read",
  async ({ db, params }) => {
    const asset = await db.asset.findFirst({
      where: { id: params.id },
      select: {
        id: true,
        code: true,
        type: true,
        district: true,
        reviewStatus: true,
        ownerId: true,
      },
    });
    if (!asset) deny();
    return NextResponse.json({ asset });
  },
);

/** PATCH /api/assets/:id: update the technical condition. */
export const PATCH = protectedRoute<{ id: string }>(
  "assets.update",
  "asset:write",
  async ({ db, params, request }) => {
    const body = (await request.json().catch(() => ({}))) as { technicalCondition?: unknown };
    if (typeof body.technicalCondition !== "string") {
      return NextResponse.json({ error: "invalid" }, { status: 400 });
    }
    const asset = await db.asset.update({
      where: { id: params.id },
      data: { technicalCondition: body.technicalCondition },
      select: { id: true, technicalCondition: true },
    });
    return NextResponse.json({ asset });
  },
);
