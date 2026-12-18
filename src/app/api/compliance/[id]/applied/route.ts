import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { markRenewalApplied } from "@/lib/compliance/service";
import { withFieldErrors } from "@/lib/expenses/respond";

/** POST /api/compliance/:id/applied (appliedAt, renewalNote?). Marks "renewal applied for". */
export const POST = protectedRoute<{ id: string }>(
  "compliance.applied",
  "compliance:work",
  async ({ db, user, params, request }) => {
    const form = (await request.formData().catch(() => null)) ?? new FormData();
    return withFieldErrors(async () =>
      NextResponse.json(await markRenewalApplied(db, user, params.id, form)),
    );
  },
);
