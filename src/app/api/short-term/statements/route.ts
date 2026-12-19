import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";
import { IMPORT_MAX_BYTES } from "@/lib/import/limits";
import { ImportFileError, detectHeaderRow, headersOf, readSpreadsheet } from "@/lib/import/read";
import {
  STATEMENT_HEADERS,
  suggestStatementColumns,
  type SavedStatementMapping,
} from "@/lib/shortterm/statement";
import { getStorage, sha256 } from "@/lib/storage";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

function cleanFileName(name: string) {
  const base = name
    .split(/[\\/]/)
    .pop()!
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  return (base || "statement").slice(0, 200);
}

/**
 * POST /api/short-term/statements (multipart: file). Stores the booking
 * statement, finds the header row and suggests the columns (the company's
 * saved mapping first). No booking is saved until the upload is confirmed.
 */
export const POST = protectedRoute(
  "statements.upload",
  "shortterm:write",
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
      sheet = await readSpreadsheet(new Uint8Array(bytes), null, STATEMENT_HEADERS);
    } catch (err) {
      if (err instanceof ImportFileError) return bad(err.code, 415);
      throw err;
    }

    const saved = (await db.statementMapping.findFirst({
      select: { columns: true, statuses: true },
    })) as SavedStatementMapping | null;
    const headerRow = detectHeaderRow(sheet.rows, STATEMENT_HEADERS);
    const columns = suggestStatementColumns(headersOf(sheet.rows, headerRow), saved ?? undefined);

    const key = `org/${user.organizationId}/statements/${randomUUID()}.${sheet.kind}`;
    const storage = getStorage();
    await storage.put(key, bytes);
    try {
      const batch = await db.statementBatch.create({
        data: {
          organizationId: user.organizationId,
          createdById: user.userId,
          fileName: cleanFileName(file.name),
          fileKind: sheet.kind,
          storageKey: key,
          sizeBytes: bytes.length,
          checksumSha256: sha256(bytes),
          sheetName: sheet.sheetName,
          headerRow,
          columns,
          statuses: saved?.statuses ?? {},
        },
        select: { id: true },
      });
      return NextResponse.json({ id: batch.id }, { status: 201 });
    } catch (err) {
      await storage.remove(key);
      throw err;
    }
  },
);
