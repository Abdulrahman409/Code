import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { maxLogoBytes } from "@/lib/branding";
import { detectFileType } from "@/lib/storage/file-type";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/**
 * GET /api/branding/logo: the company logo of the signed-in user's
 * organization. The organization comes from the session, never from the
 * request, so another company's logo cannot be asked for.
 */
export const GET = protectedRoute("branding.logo", "branding:read", async ({ db }) => {
  const org = await db.organization.findFirst({ select: { logo: true, logoMime: true } });
  if (!org?.logo || !org.logoMime) return bad("notFound", 404);
  return new Response(new Uint8Array(org.logo), {
    headers: {
      "Content-Type": org.logoMime,
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

/**
 * POST /api/branding/logo (multipart: file). The admin replaces the logo.
 * PNG, JPEG or WebP only, checked from the file's first bytes.
 */
export const POST = protectedRoute(
  "branding.upload",
  "settings:manage",
  async ({ db, request }) => {
    const limit = maxLogoBytes();
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > limit + 64 * 1024) return bad("tooLarge", 413);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File) || file.size === 0) return bad("file");
    if (file.size > limit) return bad("tooLarge", 413);
    const bytes = Buffer.from(await file.arrayBuffer());
    const type = detectFileType(bytes);
    if (!type || !["image/png", "image/jpeg", "image/webp"].includes(type.mime)) {
      return bad("fileType", 415);
    }
    const org = await db.organization.findFirst({ select: { id: true } });
    await db.organization.update({
      where: { id: org!.id },
      data: { logo: bytes, logoMime: type.mime, logoUpdatedAt: new Date() },
    });
    return NextResponse.json({ ok: true });
  },
);

/** DELETE /api/branding/logo: the admin removes the logo. */
export const DELETE = protectedRoute("branding.remove", "settings:manage", async ({ db }) => {
  const org = await db.organization.findFirst({ select: { id: true } });
  await db.organization.update({
    where: { id: org!.id },
    data: { logo: null, logoMime: null, logoUpdatedAt: null },
  });
  return NextResponse.json({ ok: true });
});
