import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { closeCase } from "@/lib/cases/service";
import { withFieldErrors } from "@/lib/expenses/respond";

/**
 * POST /api/leases/:id/case/close (form: reason, note). Closes the lease's
 * open case. Portfolio manager only.
 */
export const POST = protectedRoute<{ id: string }>(
  "cases.close",
  "case:close",
  async ({ db, user, params, request }) => {
    const form = (await request.formData().catch(() => null)) ?? new FormData();
    return withFieldErrors(async () => {
      const closed = await closeCase(db, user, params.id, form);
      return NextResponse.json(closed);
    });
  },
);
