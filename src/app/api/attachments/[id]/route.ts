import { deny, protectedRoute } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { getStorage, sha256 } from "@/lib/storage";

/**
 * GET /api/attachments/:id. The only way to read an uploaded file: the scoped
 * client finds the record only if the caller may see its asset. 403 otherwise.
 * Add ?download=1 to save the file instead of opening it.
 */
export const GET = protectedRoute<{ id: string }>(
  "attachments.get",
  "asset:read",
  async ({ db, user, params, request }) => {
    const row = await db.attachment.findFirst({
      where: { id: params.id },
      select: {
        kind: true,
        storageKey: true,
        fileName: true,
        mimeType: true,
        checksumSha256: true,
      },
    });
    if (!row) deny();
    // Receipts are financial records: only roles that read reports see them.
    if (row.kind === "RECEIPT" && !can(user.role, "reports:read")) deny();
    // Formal notices belong to arrears cases: only roles that read cases see them.
    if (row.kind === "NOTICE" && !can(user.role, "case:read")) deny();
    // Maintenance photos and contractor invoices: only roles that read maintenance.
    if (
      (row.kind === "MAINTENANCE_PHOTO" || row.kind === "INVOICE") &&
      !can(user.role, "maintenance:read")
    )
      deny();
    // Licences and certificates: only roles that read compliance.
    if (row.kind === "COMPLIANCE" && !can(user.role, "compliance:read")) deny();

    const bytes = await getStorage().get(row.storageKey);
    if (!bytes) return new Response("Not found", { status: 404 });
    if (sha256(bytes) !== row.checksumSha256) {
      return new Response("File failed its integrity check", { status: 500 });
    }

    const download = new URL(request.url).searchParams.get("download") === "1";
    const disposition = `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(row.fileName)}`;
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": row.mimeType,
        "Content-Length": String(bytes.length),
        "Content-Disposition": disposition,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        // Locks down images opened on their own. Not for PDFs: Chrome will not show a
        // PDF under a sandbox policy.
        ...(row.mimeType.startsWith("image/")
          ? { "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox" }
          : {}),
      },
    });
  },
);
