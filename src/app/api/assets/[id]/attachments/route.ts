import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { deny, protectedRoute } from "@/lib/authz/guard";
import { mayEdit } from "@/lib/review/status";
import { getStorage, sha256 } from "@/lib/storage";
import { detectFileType, maxUploadBytes } from "@/lib/storage/file-type";

/** Kinds that can be attached to an asset here. Lease documents come with leases (Phase 4). */
const ASSET_KINDS = ["DEED", "PHOTO", "OTHER"] as const;
type AssetKind = (typeof ASSET_KINDS)[number];

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Keeps the original name for display only; it is never used as a path. */
function cleanFileName(name: string, ext: string) {
  const base = name
    .split(/[\\/]/)
    .pop()!
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  return (base || `file.${ext}`).slice(0, 200);
}

/**
 * POST /api/assets/:id/attachments (multipart: kind, file).
 * Anyone who may edit the asset may attach files to it (reviewers only while
 * it waits for review). 403 outside scope. Uploading does not change the
 * asset's review status.
 */
export const POST = protectedRoute<{ id: string }>(
  "attachments.upload",
  "asset:write",
  async ({ db, user, params, request }) => {
    const asset = await db.asset.findFirst({
      where: { id: params.id },
      select: { id: true, reviewStatus: true },
    });
    if (!asset || !mayEdit(user, asset.reviewStatus)) deny();

    const limit = maxUploadBytes();
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > limit + 64 * 1024) return bad("tooLarge", 413);

    const form = await request.formData().catch(() => null);
    const kind = form?.get("kind");
    const file = form?.get("file");
    if (typeof kind !== "string" || !ASSET_KINDS.includes(kind as AssetKind)) return bad("kind");
    if (!(file instanceof File) || file.size === 0) return bad("file");
    if (file.size > limit) return bad("tooLarge", 413);

    const bytes = Buffer.from(await file.arrayBuffer());
    const type = detectFileType(bytes);
    if (!type) return bad("fileType", 415);

    const key = `org/${user.organizationId}/assets/${asset.id}/${randomUUID()}.${type.ext}`;
    const storage = getStorage();
    await storage.put(key, bytes);
    try {
      const attachment = await db.attachment.create({
        data: {
          assetId: asset.id,
          kind: kind as AssetKind,
          storageKey: key,
          fileName: cleanFileName(file.name, type.ext),
          mimeType: type.mime,
          sizeBytes: bytes.length,
          checksumSha256: sha256(bytes),
          uploadedById: user.userId,
        } as never,
        select: { id: true, kind: true, fileName: true, mimeType: true, sizeBytes: true },
      });
      return NextResponse.json({ attachment }, { status: 201 });
    } catch (err) {
      await storage.remove(key);
      throw err;
    }
  },
);
