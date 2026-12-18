import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { addDocument } from "@/lib/compliance/service";
import { withFieldErrors } from "@/lib/expenses/respond";
import { maxUploadBytes } from "@/lib/storage/file-type";

/**
 * POST /api/assets/:id/compliance (multipart: documentTypeId, unitId? for
 * unit-level types, number?, authority?, issueDate?, expiryDate, note?, file).
 * Records a licence or certificate. Portfolio manager and agents; 403 for a
 * property outside scope.
 */
export const POST = protectedRoute<{ id: string }>(
  "compliance.add",
  "compliance:work",
  async ({ db, user, params, request }) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > maxUploadBytes() + 64 * 1024) {
      return NextResponse.json({ error: "tooLarge" }, { status: 413 });
    }
    const form = (await request.formData().catch(() => null)) ?? new FormData();
    return withFieldErrors(async () => {
      const doc = await addDocument(db, user, params.id, form);
      return NextResponse.json({ id: doc.id }, { status: 201 });
    });
  },
);
