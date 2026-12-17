import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { withFieldErrors } from "@/lib/expenses/respond";
import { createRequest, MAX_PHOTOS } from "@/lib/maintenance/service";
import { maxUploadBytes } from "@/lib/storage/file-type";

/**
 * POST /api/maintenance (multipart: assetId, unitId?, jobTypeId, description,
 * photos? up to 3). Raises a request on a property in the caller's scope.
 * Portfolio manager and agents.
 */
export const POST = protectedRoute(
  "maintenance.create",
  "maintenance:work",
  async ({ db, user, request }) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > MAX_PHOTOS * maxUploadBytes() + 64 * 1024) {
      return NextResponse.json({ error: "tooLarge" }, { status: 413 });
    }
    const form = (await request.formData().catch(() => null)) ?? new FormData();
    return withFieldErrors(async () => {
      const saved = await createRequest(db, user, form);
      return NextResponse.json(saved, { status: 201 });
    });
  },
);
