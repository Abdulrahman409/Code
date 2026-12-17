import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { withFieldErrors } from "@/lib/expenses/respond";
import { createExpense } from "@/lib/expenses/service";
import { maxUploadBytes } from "@/lib/storage/file-type";

/**
 * POST /api/assets/:id/expenses (multipart: type, date, amount, note, receipt?).
 * Portfolio manager and finance only. 403 for an asset outside scope.
 */
export const POST = protectedRoute<{ id: string }>(
  "expenses.create",
  "expense:write",
  async ({ db, user, params, request }) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > maxUploadBytes() + 64 * 1024) {
      return NextResponse.json({ error: "tooLarge" }, { status: 413 });
    }
    const form = (await request.formData().catch(() => null)) ?? new FormData();
    return withFieldErrors(async () => {
      const expense = await createExpense(db, user, params.id, form);
      return NextResponse.json({ expense: { id: expense.id } }, { status: 201 });
    });
  },
);
