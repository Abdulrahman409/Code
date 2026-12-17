import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { withFieldErrors } from "@/lib/expenses/respond";
import { approveOrder } from "@/lib/maintenance/service";

/** POST /api/maintenance/:id/approve. The portfolio manager approves an order above the limit. */
export const POST = protectedRoute<{ id: string }>(
  "maintenance.approve",
  "maintenance:approve",
  async ({ db, user, params }) => {
    return withFieldErrors(async () => NextResponse.json(await approveOrder(db, user, params.id)));
  },
);
