import { Prisma } from "@/generated/prisma/client";
import type { ScopedDb } from "@/lib/db/scoped";
import { suggestionsOf } from "./service";
import { FIELDS_BY_KIND, type ReadKind } from "./types";

/** One file's reading, ready for the screen (plain values only). */
export type SuggestionView = {
  submissionId: string;
  kind: ReadKind;
  attachmentId: string;
  fileName: string;
  readAt: string;
  fields: { name: string; value: string; confidence: number; low: boolean }[];
};

async function readingsFor(
  db: ScopedDb,
  assetId: string,
  kind: ReadKind,
  where: { status?: "PENDING" },
  limit: number,
): Promise<SuggestionView[]> {
  const submissions = await db.submission.findMany({
    where: { assetId, ...where, NOT: { suggestedValues: { equals: Prisma.DbNull } } },
    orderBy: { createdAt: "desc" },
    take: Number.isFinite(limit) ? 10 : undefined,
    select: { id: true, suggestedValues: true, createdAt: true },
  });
  const list = submissions.flatMap((s) =>
    (suggestionsOf(s.suggestedValues)?.readings ?? [])
      .filter((r) => r.kind === kind)
      .map((r) => ({ reading: r, at: s.createdAt, submissionId: s.id })),
  );
  if (list.length === 0) return [];
  const files = await db.attachment.findMany({
    where: { id: { in: list.map((l) => l.reading.attachmentId) } },
    select: { id: true, fileName: true },
  });
  return list.slice(0, limit).flatMap(({ reading, at, submissionId }) => {
    const file = files.find((f) => f.id === reading.attachmentId);
    if (!file) return [];
    return [
      {
        submissionId,
        kind,
        attachmentId: file.id,
        fileName: file.fileName,
        readAt: at.toISOString(),
        fields: FIELDS_BY_KIND[kind].flatMap((name) => {
          const f = reading.fields[name];
          return f && f.value !== null
            ? [
                {
                  name,
                  value: f.value,
                  confidence: f.confidence,
                  low: reading.lowConfidence.includes(name),
                },
              ]
            : [];
        }),
      },
    ];
  });
}

/** Deed readings from the entries now waiting for review. */
export function deedSuggestions(db: ScopedDb, assetId: string) {
  return readingsFor(db, assetId, "DEED", { status: "PENDING" }, 5);
}

/**
 * Lease readings from the asset's recent entries, whatever their review
 * state: a lease is often entered after the asset is approved.
 */
export function leaseSuggestions(db: ScopedDb, assetId: string) {
  return readingsFor(db, assetId, "LEASE", {}, 5);
}

/**
 * Every reading from the entries now waiting for review, deeds and leases.
 * The reviewer marks each value in these before approving (decided 16
 * December 2026). No limit, so the screen and the approval check agree.
 */
export async function readingsToMark(db: ScopedDb, assetId: string) {
  const [deeds, leases] = await Promise.all([
    readingsFor(db, assetId, "DEED", { status: "PENDING" }, Infinity),
    readingsFor(db, assetId, "LEASE", { status: "PENDING" }, Infinity),
  ]);
  return [...deeds, ...leases];
}
