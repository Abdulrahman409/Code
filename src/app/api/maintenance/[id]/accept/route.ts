import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { withFieldErrors } from "@/lib/expenses/respond";
import { acceptRequest } from "@/lib/maintenance/service";

/** POST /api/maintenance/:id/accept. Staff accept a tenant's request. */
export const POST = protectedRoute<{ id: string }>(
  "maintenance.accept",
  "maintenance:work",
  async ({ db, user, params }) => {
    return withFieldErrors(async () => NextResponse.json(await acceptRequest(db, user, params.id)));
  },
);
