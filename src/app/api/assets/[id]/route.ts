import { NextResponse } from "next/server";
import { deny, protectedRoute } from "@/lib/authz/guard";
import { technicalCondition } from "@/lib/register/schemas";
import { mayEdit, statusAfterChange } from "@/lib/review/status";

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

/**
 * PATCH /api/assets/:id: update the technical condition (GOOD, FAIR, POOR or
 * null). Like every edit, it returns the asset to draft until approved again
 * (a correction during review keeps it waiting for review; see src/lib/review/status.ts).
 */
export const PATCH = protectedRoute<{ id: string }>(
  "assets.update",
  "asset:write",
  async ({ db, user, params, request }) => {
    // Scope first, so a bad body never reveals whether the asset exists.
    const found = await db.asset.findFirst({
      where: { id: params.id },
      select: { id: true, reviewStatus: true },
    });
    if (!found || !mayEdit(user, found.reviewStatus)) deny();
    const body = (await request.json().catch(() => ({}))) as { technicalCondition?: unknown };
    const parsed = technicalCondition.safeParse(body.technicalCondition);
    if (body.technicalCondition === undefined || !parsed.success) {
      return NextResponse.json({ error: "invalid" }, { status: 400 });
    }
    const asset = await db.asset.update({
      where: { id: params.id },
      data: {
        technicalCondition: parsed.data,
        ...statusAfterChange(user, found.reviewStatus),
      },
      select: { id: true, technicalCondition: true, reviewStatus: true },
    });
    return NextResponse.json({ asset });
  },
);
