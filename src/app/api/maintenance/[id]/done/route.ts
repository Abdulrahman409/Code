import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { withFieldErrors } from "@/lib/expenses/respond";
import { finishOrder } from "@/lib/maintenance/service";
import { maxUploadBytes } from "@/lib/storage/file-type";

/** POST /api/maintenance/:id/done (finalCost, invoice). Finishes the order and adds the expense. */
export const POST = protectedRoute<{ id: string }>(
  "maintenance.done",
  "maintenance:work",
  async ({ db, user, params, request }) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > maxUploadBytes() + 64 * 1024) {
      return NextResponse.json({ error: "tooLarge" }, { status: 413 });
    }
    const form = (await request.formData().catch(() => null)) ?? new FormData();
    return withFieldErrors(async () =>
      NextResponse.json(await finishOrder(db, user, params.id, form)),
    );
  },
);
