import type { Prisma } from "@/generated/prisma/client";
import type { ScopedDb } from "@/lib/db/scoped";
import { aiThreshold } from "@/lib/settings/service";
import { getStorage } from "@/lib/storage";
import { ClaudeReader } from "./claude-reader";
import {
  READABLE_TYPES,
  type DocumentReader,
  type FieldReadings,
  type ReaderResult,
  type Reading,
  type ReadKind,
  type ReadableType,
  type Suggestions,
} from "./types";

/**
 * Reads the deeds and leases of one intake submission and stores the
 * suggestions on it (Submission.suggestedValues).
 *
 * Runs only when all of these hold: an API key is configured, the
 * organization has set its threshold, and the asset's owner has given
 * consent. Each file is read by the main model; if the call fails or any
 * field it read is below the threshold, the file is read again by the
 * fallback model, which replaces those fields when it is more confident.
 * Every call is logged in AiReadingCall, failed ones included.
 */

export type ReadOutcome =
  | { status: "skipped"; reason: "noReader" | "noThreshold" | "noConsent" | "nothingToRead" }
  | { status: "read"; files: number };

/** Models from the environment, with the defaults of fixed decision 2. */
export function readingModels() {
  return {
    main: process.env.AI_READING_MODEL || "claude-haiku-5-5",
    fallback: process.env.AI_READING_FALLBACK_MODEL || "claude-sonnet-5-5",
  };
}

/** The Claude reader when an API key is configured; otherwise none. */
export function defaultReader(): DocumentReader | null {
  return process.env.ANTHROPIC_API_KEY ? new ClaudeReader() : null;
}

function isReadable(mime: string): mime is ReadableType {
  return (READABLE_TYPES as readonly string[]).includes(mime);
}

/** Fields with a value read below the threshold. A field not found is not "low". */
function lowFields(fields: FieldReadings, threshold: number) {
  return Object.entries(fields)
    .filter(([, f]) => f.value !== null && f.confidence < threshold)
    .map(([name]) => name);
}

export async function readSubmission(
  db: ScopedDb,
  submissionId: string,
  reader: DocumentReader | null = defaultReader(),
): Promise<ReadOutcome> {
  if (!reader) return { status: "skipped", reason: "noReader" };
  const threshold = await aiThreshold(db);
  if (threshold === null) return { status: "skipped", reason: "noThreshold" };

  const submission = await db.submission.findFirst({
    where: { id: submissionId },
    select: { id: true, organizationId: true, assetId: true },
  });
  if (!submission?.assetId) return { status: "skipped", reason: "noConsent" };
  const asset = await db.asset.findFirst({
    where: { id: submission.assetId },
    select: { ownerId: true },
  });
  const owner = asset
    ? await db.owner.findFirst({ where: { id: asset.ownerId }, select: { aiReadingConsent: true } })
    : null;
  if (!owner?.aiReadingConsent) return { status: "skipped", reason: "noConsent" };

  const files = await db.attachment.findMany({
    where: { submissionId, kind: { in: ["DEED", "LEASE"] } },
    select: { id: true, kind: true, mimeType: true, storageKey: true },
    orderBy: { uploadedAt: "asc" },
  });
  const readable = files.filter((f) => isReadable(f.mimeType));
  if (readable.length === 0) return { status: "skipped", reason: "nothingToRead" };

  const models = readingModels();
  const call = async (attachmentId: string, input: Parameters<DocumentReader["read"]>[0]) => {
    let result: ReaderResult;
    try {
      result = await reader.read(input);
    } catch (err) {
      // Network or API error. Only the error type is logged, never content.
      console.error(`AI reading call failed (${err instanceof Error ? err.name : "error"})`);
      result = { fields: null, inputTokens: null, outputTokens: null };
    }
    await db.aiReadingCall.create({
      data: {
        organizationId: submission.organizationId,
        assetId: submission.assetId,
        attachmentId,
        model: input.model,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        succeeded: result.fields !== null,
      },
    });
    return result;
  };

  const readings: Reading[] = [];
  for (const file of readable) {
    const data = await getStorage().get(file.storageKey);
    if (!data) continue;
    const kind = file.kind as ReadKind;
    const input = { kind, mediaType: file.mimeType as ReadableType, data };
    const used = [models.main];
    const first = await call(file.id, { ...input, model: models.main });
    let fields = first.fields;
    const low = fields ? lowFields(fields, threshold) : [];

    if ((fields === null || low.length > 0) && models.fallback !== models.main) {
      used.push(models.fallback);
      const second = await call(file.id, { ...input, model: models.fallback });
      if (fields === null) {
        fields = second.fields;
      } else if (second.fields) {
        for (const name of low) {
          const better = second.fields[name];
          if (better && better.value !== null && better.confidence > fields[name].confidence) {
            fields[name] = better;
          }
        }
      }
    }
    if (fields === null) continue;
    readings.push({
      attachmentId: file.id,
      kind,
      models: used,
      fields,
      lowConfidence: lowFields(fields, threshold),
    });
  }

  const suggestions: Suggestions = { threshold, readings };
  await db.submission.update({
    where: { id: submission.id },
    data: { suggestedValues: suggestions as unknown as Prisma.InputJsonValue },
  });
  return { status: "read", files: readings.length };
}

/** Reads a stored submission's suggestions, or null when there are none. */
export function suggestionsOf(value: unknown): Suggestions | null {
  if (!value || typeof value !== "object") return null;
  const s = value as Partial<Suggestions>;
  return Array.isArray(s.readings) && typeof s.threshold === "number" ? (s as Suggestions) : null;
}
