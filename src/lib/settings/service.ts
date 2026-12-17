import { z } from "zod";
import type { ScopedDb } from "@/lib/db/scoped";

/**
 * Organization settings that are not fee parameters. Each value lives in the
 * Setting table; code never falls back to a built-in number (CLAUDE.md).
 */

/**
 * The AI reading threshold as a share from 0 to 1, or null when the
 * organization has not set it. With no threshold, AI reading does not run.
 */
export async function aiThreshold(db: ScopedDb): Promise<number | null> {
  const row = await db.setting.findFirst({
    where: { key: "AI_LOW_CONFIDENCE_THRESHOLD" },
    select: { value: true },
  });
  return row ? Number(row.value) : null;
}

/** The form takes a whole percentage from 1 to 100. */
export const thresholdSchema = z.object({
  percent: z.coerce
    .number({ message: "err.number" })
    .int({ message: "err.number" })
    .min(1, { message: "err.number" })
    .max(100, { message: "err.number" }),
});

export async function setAiThreshold(db: ScopedDb, organizationId: string, percent: number) {
  const value = (percent / 100).toFixed(2);
  const existing = await db.setting.findFirst({
    where: { key: "AI_LOW_CONFIDENCE_THRESHOLD" },
    select: { id: true },
  });
  if (existing) {
    await db.setting.update({ where: { id: existing.id }, data: { value } });
  } else {
    await db.setting.create({
      data: { organizationId, key: "AI_LOW_CONFIDENCE_THRESHOLD", value },
    });
  }
}

/**
 * Arrears cases: days late before a case opens by itself (after-pilot item 3),
 * or null when not set. With no value, no case opens by itself.
 */
export async function caseDays(db: ScopedDb): Promise<number | null> {
  const row = await db.setting.findFirst({
    where: { key: "ARREARS_CASE_DAYS" },
    select: { value: true },
  });
  return row ? Number(row.value) : null;
}

/** Whole days from 1 to 365. */
export const caseDaysSchema = z.object({
  days: z.coerce
    .number({ message: "err.number" })
    .int({ message: "err.number" })
    .min(1, { message: "err.number" })
    .max(365, { message: "err.number" }),
});

export async function setCaseDays(db: ScopedDb, organizationId: string, days: number) {
  const value = String(days);
  const existing = await db.setting.findFirst({
    where: { key: "ARREARS_CASE_DAYS" },
    select: { id: true },
  });
  if (existing) {
    await db.setting.update({ where: { id: existing.id }, data: { value } });
  } else {
    await db.setting.create({ data: { organizationId, key: "ARREARS_CASE_DAYS", value } });
  }
}
