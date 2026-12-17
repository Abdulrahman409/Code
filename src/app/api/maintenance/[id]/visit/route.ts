import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { withFieldErrors } from "@/lib/expenses/respond";
import { recordVisit } from "@/lib/maintenance/service";
import { maxUploadBytes } from "@/lib/storage/file-type";

/** POST /api/maintenance/:id/visit (visitedAt, Riyadh time). Records the contractor's visit. */
export const POST = protectedRoute<{ id: string }>(
  "maintenance.visit",
  "maintenance:work",
  async ({ db, params, request }) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > maxUploadBytes() + 64 * 1024) {
      return NextResponse.json({ error: "tooLarge" }, { status: 413 });
    }
    const form = (await request.formData().catch(() => null)) ?? new FormData();
    return withFieldErrors(async () => NextResponse.json(await recordVisit(db, params.id, form)));
  },
);
