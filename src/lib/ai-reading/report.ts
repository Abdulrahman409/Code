import type { ScopedDb } from "@/lib/db/scoped";

/**
 * How accurate AI reading has been, from the reviewers' marks (decided 16
 * December 2026), plus the call log. Counts only; no values are shown.
 */

export type Tally = { marked: number; correct: number };

const empty = (): Tally => ({ marked: 0, correct: 0 });
const add = (t: Tally, correct: boolean) => {
  t.marked += 1;
  if (correct) t.correct += 1;
};

/** Share correct as a whole percentage, or null with nothing marked. */
export const share = (t: Tally) =>
  t.marked === 0 ? null : Math.round((t.correct / t.marked) * 100);

export async function accuracyReport(db: ScopedDb) {
  const marks = await db.aiFieldMark.findMany({
    select: { submissionId: true, kind: true, field: true, correct: true, lowConfidence: true },
  });

  const total = empty();
  const byKind = { DEED: empty(), LEASE: empty() } as Record<string, Tally>;
  const byBand = { high: empty(), low: empty() };
  const byField = new Map<string, Tally>();
  const byEntry = new Map<string, Tally>();
  for (const m of marks) {
    add(total, m.correct);
    add((byKind[m.kind] ??= empty()), m.correct);
    add(m.lowConfidence ? byBand.low : byBand.high, m.correct);
    if (!byField.has(m.field)) byField.set(m.field, empty());
    add(byField.get(m.field)!, m.correct);
    if (!byEntry.has(m.submissionId)) byEntry.set(m.submissionId, empty());
    add(byEntry.get(m.submissionId)!, m.correct);
  }

  const submissions = await db.submission.findMany({
    where: { id: { in: [...byEntry.keys()] } },
    select: { id: true, assetId: true, createdAt: true, reviewedAt: true },
    orderBy: { createdAt: "desc" },
  });
  const assets = await db.asset.findMany({
    where: { id: { in: submissions.flatMap((s) => s.assetId ?? []) } },
    select: { id: true, code: true },
  });
  const entries = submissions.map((s) => ({
    submissionId: s.id,
    assetId: s.assetId,
    assetCode: assets.find((a) => a.id === s.assetId)?.code ?? "—",
    sentAt: s.createdAt,
    tally: byEntry.get(s.id)!,
  }));

  const calls = await db.aiReadingCall.findMany({
    select: { succeeded: true, inputTokens: true, outputTokens: true, model: true },
  });
  const callTotals = {
    calls: calls.length,
    failed: calls.filter((c) => !c.succeeded).length,
    inputTokens: calls.reduce((n, c) => n + (c.inputTokens ?? 0), 0),
    outputTokens: calls.reduce((n, c) => n + (c.outputTokens ?? 0), 0),
    files: 0,
  };
  const filesRead = await db.aiReadingCall.findMany({
    distinct: ["attachmentId"],
    select: { attachmentId: true },
  });
  callTotals.files = filesRead.length;

  return {
    total,
    byKind,
    byBand,
    byField: [...byField.entries()].map(([field, tally]) => ({ field, tally })),
    entries,
    calls: callTotals,
  };
}
