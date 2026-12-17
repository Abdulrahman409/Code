import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { withFieldErrors } from "@/lib/expenses/respond";
import { updateExpense } from "@/lib/expenses/service";
import { maxUploadBytes } from "@/lib/storage/file-type";

/**
 * PUT /api/expenses/:id (multipart, same fields as creating one).
 * Corrects an expense; a new receipt is added beside the earlier one.
 * Expenses are never deleted, so there is no DELETE.
 */
export const PUT = protectedRoute<{ id: string }>(
  "expenses.update",
  "expense:write",
  async ({ db, user, params, request }) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > maxUploadBytes() + 64 * 1024) {
      return NextResponse.json({ error: "tooLarge" }, { status: 413 });
    }
    const form = (await request.formData().catch(() => null)) ?? new FormData();
    return withFieldErrors(async () => {
      const expense = await updateExpense(db, user, params.id, form);
      return NextResponse.json({ expense: { id: expense.id } });
    });
  },
);
