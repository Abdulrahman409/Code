import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { recordContact } from "@/lib/cases/service";
import { withFieldErrors } from "@/lib/expenses/respond";
import { maxUploadBytes } from "@/lib/storage/file-type";

/**
 * POST /api/leases/:id/case/contacts (multipart: type, date, note, nextStep,
 * nextStepDue, stage, notice?). Records a contact on the lease's open case.
 * Portfolio manager and agents, within their scope.
 */
export const POST = protectedRoute<{ id: string }>(
  "cases.contact",
  "case:work",
  async ({ db, user, params, request }) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > maxUploadBytes() + 64 * 1024) {
      return NextResponse.json({ error: "tooLarge" }, { status: 413 });
    }
    const form = (await request.formData().catch(() => null)) ?? new FormData();
    return withFieldErrors(async () => {
      const saved = await recordContact(db, user, params.id, form);
      return NextResponse.json(saved, { status: 201 });
    });
  },
);
