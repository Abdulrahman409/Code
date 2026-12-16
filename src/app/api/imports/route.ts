import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { suggestColumns, type SavedMapping } from "@/lib/import/fields";
import { IMPORT_MAX_BYTES } from "@/lib/import/limits";
import { ImportFileError, detectHeaderRow, headersOf, readSpreadsheet } from "@/lib/import/read";
import { getStorage, sha256 } from "@/lib/storage";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

function cleanFileName(name: string) {
  const base = name
    .split(/[\\/]/)
    .pop()!
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  return (base || "import").slice(0, 200);
}

/**
 * POST /api/imports (multipart: file). Stores the spreadsheet, finds the
 * header row and suggests a mapping (the organization's saved mapping first).
 * Nothing goes into the register until the import is confirmed.
 */
export const POST = protectedRoute(
  "imports.upload",
  "import:run",
  async ({ db, user, request }) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > IMPORT_MAX_BYTES + 64 * 1024) return bad("tooLarge", 413);

    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File) || file.size === 0) return bad("file");
    if (file.size > IMPORT_MAX_BYTES) return bad("tooLarge", 413);

    const bytes = Buffer.from(await file.arrayBuffer());
    let sheet;
    try {
      sheet = await readSpreadsheet(new Uint8Array(bytes));
    } catch (err) {
      if (err instanceof ImportFileError) return bad(err.code, 415);
      throw err;
    }

    const saved = await db.importMapping.findFirst({ select: { columns: true, values: true } });
    const headerRow = detectHeaderRow(sheet.rows);
    const columns = suggestColumns(
      headersOf(sheet.rows, headerRow),
      (saved ?? undefined) as SavedMapping | undefined,
    );

    const key = `org/${user.organizationId}/imports/${randomUUID()}.${sheet.kind}`;
    const storage = getStorage();
    await storage.put(key, bytes);
    try {
      const batch = await db.importBatch.create({
        data: {
          createdById: user.userId,
          fileName: cleanFileName(file.name),
          fileKind: sheet.kind,
          storageKey: key,
          sizeBytes: bytes.length,
          checksumSha256: sha256(bytes),
          sheetName: sheet.sheetName,
          headerRow,
          columns,
          values: saved?.values ?? {},
        } as never,
        select: { id: true },
      });
      return NextResponse.json({ id: batch.id }, { status: 201 });
    } catch (err) {
      await storage.remove(key);
      throw err;
    }
  },
);
