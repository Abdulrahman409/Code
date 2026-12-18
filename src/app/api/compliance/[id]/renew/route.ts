import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { renewDocument } from "@/lib/compliance/service";
import { withFieldErrors } from "@/lib/expenses/respond";
import { maxUploadBytes } from "@/lib/storage/file-type";

/**
 * POST /api/compliance/:id/renew (multipart: number?, authority?, issueDate?,
 * expiryDate, note?, file). Adds the renewed record; the old one stays as history.
 */
export const POST = protectedRoute<{ id: string }>(
  "compliance.renew",
  "compliance:work",
  async ({ db, user, params, request }) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > maxUploadBytes() + 64 * 1024) {
      return NextResponse.json({ error: "tooLarge" }, { status: 413 });
    }
    const form = (await request.formData().catch(() => null)) ?? new FormData();
    return withFieldErrors(async () => {
      const doc = await renewDocument(db, user, params.id, form);
      return NextResponse.json({ id: doc.id }, { status: 201 });
    });
  },
);
