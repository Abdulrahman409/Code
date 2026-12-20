import { after, NextResponse } from "next/server";
import { z } from "zod";
import { readSubmission } from "@/lib/ai-reading/service";
import { protectedRoute } from "@/lib/authz/guard";
import { InputError } from "@/lib/authz/types";
import { IntakeBusyError, MAX_FILES, submitEntry, type IntakeFile } from "@/lib/intake/service";
import { maxUploadBytes } from "@/lib/storage/file-type";
import { ASSET_TYPES } from "@/lib/register/constants";

const entrySchema = z.object({
  clientRequestId: z.string(),
  assetId: z.string().min(1).nullable().default(null),
  newAsset: z
    .object({ ownerId: z.string().min(1), type: z.enum(ASSET_TYPES) })
    .nullable()
    .default(null),
  values: z.record(z.string(), z.string()).default({}),
});

/**
 * POST /api/intake: one entry from the phone form (Phase 6).
 * Multipart: "entry" (JSON: clientRequestId, assetId or newAsset, values),
 * then any number of "file" parts, each with a "kind" part in the same order.
 *
 * 201 with { submissionId, assetId } for a new entry; 200 with the same body
 * when the phone sends an entry again that already arrived in full. 503 while
 * an earlier try of the same entry is still being saved. 400 with field
 * errors the phone shows to the agent; 403 outside the user's scope.
 * When the owner has consented, deeds and leases are then read by AI
 * (src/lib/ai-reading/service.ts).
 */
export const POST = protectedRoute(
  "intake.submit",
  "intake:submit",
  async ({ db, user, request }) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > maxUploadBytes() * MAX_FILES + 1024 * 1024) {
      return NextResponse.json({ error: "tooLarge" }, { status: 413 });
    }
    const form = await request.formData().catch(() => null);
    const raw = form?.get("entry");
    let json: unknown = null;
    try {
      json = typeof raw === "string" ? JSON.parse(raw) : null;
    } catch {
      json = null;
    }
    const entry = entrySchema.safeParse(json);
    if (!entry.success) return NextResponse.json({ error: "invalid" }, { status: 400 });

    const kinds = form!.getAll("kind");
    const parts = form!.getAll("file");
    if (kinds.length !== parts.length)
      return NextResponse.json({ error: "invalid" }, { status: 400 });
    const files: IntakeFile[] = [];
    for (const [i, part] of parts.entries()) {
      if (!(part instanceof File)) return NextResponse.json({ error: "invalid" }, { status: 400 });
      files.push({
        kind: String(kinds[i]),
        name: part.name,
        bytes: Buffer.from(await part.arrayBuffer()),
      });
    }

    try {
      const result = await submitEntry(db, user, entry.data, files);
      if (!result.repeated) {
        // AI reading (optional, consent only) runs after the reply, so the
        // phone never waits for it. It is best effort: if the server stops
        // first, the entry is still saved and is keyed by hand.
        after(async () => {
          try {
            await readSubmission(db, result.submissionId);
          } catch (err) {
            console.error(`AI reading failed (${err instanceof Error ? err.name : "error"})`);
          }
        });
      }
      return NextResponse.json(
        { submissionId: result.submissionId, assetId: result.assetId, review: result.review },
        { status: result.repeated ? 200 : 201 },
      );
    } catch (err) {
      if (err instanceof InputError) {
        return NextResponse.json({ error: "invalid", fieldErrors: err.fields }, { status: 400 });
      }
      if (err instanceof IntakeBusyError) {
        // An earlier try of this entry is still being saved; the phone keeps it and tries again.
        return NextResponse.json(
          { error: "busy" },
          { status: 503, headers: { "Retry-After": "60" } },
        );
      }
      throw err;
    }
  },
);
