import { InputError, type UserContext } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { readingsToMark } from "./queries";

/**
 * The reviewer's correct-or-wrong marks on AI-read values (decided 16
 * December 2026). Sent with the approve button as form fields named
 * `mark:<attachmentId>:<field>` with the value "correct" or "wrong".
 * Approval is refused until every value read from the entries waiting for
 * review has a mark. Returning an asset needs none.
 */

export type MarkValue = "correct" | "wrong";

export const markName = (attachmentId: string, field: string) => `mark:${attachmentId}:${field}`;

/** Picks the mark fields out of a submitted form. Anything else is ignored. */
export function marksFrom(values: Record<string, unknown>): Map<string, MarkValue> {
  const marks = new Map<string, MarkValue>();
  for (const [key, value] of Object.entries(values)) {
    if (key.startsWith("mark:") && (value === "correct" || value === "wrong")) {
      marks.set(key, value);
    }
  }
  return marks;
}

/** Checks that every value has a mark, then saves them. A mark given again replaces the old one. */
export async function saveMarks(
  db: ScopedDb,
  user: UserContext,
  assetId: string,
  marks: Map<string, MarkValue>,
) {
  const readings = await readingsToMark(db, assetId);
  const missing: Record<string, string> = {};
  for (const r of readings) {
    for (const f of r.fields) {
      const name = markName(r.attachmentId, f.name);
      if (!marks.has(name)) missing[name] = "err.markNeeded";
    }
  }
  if (Object.keys(missing).length > 0) {
    throw new InputError({ _form: "aiMarksMissing", ...missing });
  }

  for (const r of readings) {
    for (const f of r.fields) {
      const correct = marks.get(markName(r.attachmentId, f.name)) === "correct";
      const existing = await db.aiFieldMark.findFirst({
        where: { attachmentId: r.attachmentId, field: f.name },
        select: { id: true },
      });
      const data = {
        correct,
        confidence: f.confidence.toFixed(4),
        lowConfidence: f.low,
        markedById: user.userId,
        markedAt: new Date(),
      };
      if (existing) {
        await db.aiFieldMark.update({ where: { id: existing.id }, data });
      } else {
        await db.aiFieldMark.create({
          data: {
            ...data,
            organizationId: user.organizationId,
            submissionId: r.submissionId,
            attachmentId: r.attachmentId,
            kind: r.kind,
            field: f.name,
          },
        });
      }
    }
  }
}
