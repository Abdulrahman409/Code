import { NextResponse } from "next/server";
import { InputError } from "@/lib/authz/types";
import { MAX_PHOTOS } from "@/lib/maintenance/service";
import { submitTenantRequest } from "@/lib/maintenance/tenant-link";
import { maxUploadBytes } from "@/lib/storage/file-type";

/**
 * POST /api/public/maintenance/[token] (multipart: category, name?,
 * description, phone, photos? up to 3). A tenant's report through a unit's
 * link. Answers the ticket number and the time it was received.
 *
 * This is the one public route that writes. It needs no sign-in: the secret
 * token is the permission, and it reaches only its own unit through
 * getTenantLinkDb. A wrong or replaced token answers 404 and nothing else.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/public/maintenance/[token]">) {
  const { token } = await ctx.params;
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_PHOTOS * maxUploadBytes() + 64 * 1024) {
    return NextResponse.json({ error: "tooLarge" }, { status: 413 });
  }
  const form = (await request.formData().catch(() => null)) ?? new FormData();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  try {
    const saved = await submitTenantRequest(token, form, ip);
    if (!saved) return NextResponse.json({ error: "notFound" }, { status: 404 });
    return NextResponse.json(
      { ok: true, ticketNumber: saved.ticketNumber, receivedAt: saved.createdAt.toISOString() },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof InputError) {
      const status = err.fields._form === "tooManyRequests" ? 429 : 400;
      return NextResponse.json({ error: "invalid", fieldErrors: err.fields }, { status });
    }
    throw err;
  }
}
