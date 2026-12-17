import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { openCaseByHand } from "@/lib/cases/service";
import { withFieldErrors } from "@/lib/expenses/respond";

/**
 * POST /api/leases/:id/case. Opens an arrears case by hand on a lease with
 * rent overdue. Portfolio manager and agents, within their scope.
 */
export const POST = protectedRoute<{ id: string }>(
  "cases.open",
  "case:work",
  async ({ db, user, params }) =>
    withFieldErrors(async () => {
      const created = await openCaseByHand(db, user, params.id);
      return NextResponse.json({ case: { id: created.id } }, { status: 201 });
    }),
);
