import { z } from "zod";
import type { DeclineKey } from "@/generated/prisma/client";
import type { ScopedDb } from "@/lib/db/scoped";
import { fromDbDate } from "@/lib/leases/dates";
import { requiredDate } from "@/lib/leases/schemas";
import { optionalText } from "@/lib/register/schemas";

/**
 * Decline alert thresholds (after-pilot item 6). Each is a company setting
 * with an effective date, kept like the fee values: a new value never
 * overwrites the old one, and the value in force on a day is the latest one
 * dated on or before it. Saving a value for a key and date that already has
 * one corrects it. A key with no value in force raises no alert.
 */

export const DECLINE_KEYS = [
  "COLLECTION_RATE_POINTS",
  "OCCUPANCY_POINTS",
  "ARREARS_RISE_PERCENT",
  "ARREARS_RISE_MIN_SAR",
  "NET_INCOME_DROP_PERCENT",
] as const satisfies readonly DeclineKey[];

/** Starting values agreed on 19 December 2026, given to every new company. */
export const STARTING_THRESHOLDS: Record<DeclineKey, string> = {
  COLLECTION_RATE_POINTS: "10",
  OCCUPANCY_POINTS: "10",
  ARREARS_RISE_PERCENT: "25",
  ARREARS_RISE_MIN_SAR: "1000",
  NET_INCOME_DROP_PERCENT: "10",
};
export const STARTING_FROM = "2026-01-01";

/** Rows holding the starting values for a new company. */
export function startingThresholds(organizationId: string) {
  return DECLINE_KEYS.map((key) => ({
    organizationId,
    key,
    value: STARTING_THRESHOLDS[key],
    effectiveFrom: new Date(`${STARTING_FROM}T00:00:00Z`),
  }));
}

const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;
const RIYALS = /^\d{1,10}(\.\d{1,2})?$/;

export const declineThresholdSchema = z
  .object({
    key: z.enum(DECLINE_KEYS, { message: "err.required" }),
    value: z.string({ message: "err.required" }).trim().min(1, { message: "err.required" }),
    effectiveFrom: requiredDate,
    note: optionalText(200),
  })
  .superRefine((v, ctx) => {
    if (v.key === "ARREARS_RISE_MIN_SAR") {
      if (!RIYALS.test(v.value))
        ctx.addIssue({ code: "custom", path: ["value"], message: "err.money" });
    } else if (!PERCENT.test(v.value) || Number(v.value) > 100) {
      ctx.addIssue({ code: "custom", path: ["value"], message: "err.percent" });
    }
  });

export type DeclineThresholdInput = z.infer<typeof declineThresholdSchema>;

export type DeclineThresholdRow = {
  id: string;
  key: DeclineKey;
  value: string;
  effectiveFrom: string;
  note: string | null;
};

/** Every stored value, newest date first within each key. */
export async function declineThresholdHistory(db: ScopedDb): Promise<DeclineThresholdRow[]> {
  const rows = await db.declineThreshold.findMany({
    orderBy: [{ key: "asc" }, { effectiveFrom: "desc" }],
    select: { id: true, key: true, value: true, effectiveFrom: true, note: true },
  });
  return rows.map((r) => ({
    ...r,
    value: r.value.toString(),
    effectiveFrom: fromDbDate(r.effectiveFrom),
  }));
}

/** The value in force on a day for each key; keys with none are left out. */
export function thresholdsInForce(rows: DeclineThresholdRow[], day: string): DeclineThresholdRow[] {
  const best = new Map<DeclineKey, DeclineThresholdRow>();
  for (const row of rows) {
    if (row.effectiveFrom > day) continue;
    const seen = best.get(row.key);
    if (!seen || row.effectiveFrom > seen.effectiveFrom) best.set(row.key, row);
  }
  return DECLINE_KEYS.flatMap((k) => (best.has(k) ? [best.get(k)!] : []));
}

/** Where each stored value stands on a day: in force, not yet in force, or replaced. */
export function thresholdStanding(rows: DeclineThresholdRow[], day: string) {
  const current = new Set(thresholdsInForce(rows, day).map((r) => r.id));
  return (row: DeclineThresholdRow): "inForce" | "upcoming" | "replaced" =>
    current.has(row.id) ? "inForce" : row.effectiveFrom > day ? "upcoming" : "replaced";
}

/** The numbers the decline rule reads, from the values in force. */
export function thresholdNumbers(rows: DeclineThresholdRow[]): Partial<Record<DeclineKey, number>> {
  return Object.fromEntries(rows.map((r) => [r.key, Number(r.value)]));
}

export async function saveDeclineThreshold(
  db: ScopedDb,
  organizationId: string,
  input: DeclineThresholdInput,
) {
  const effectiveFrom = new Date(`${input.effectiveFrom}T00:00:00Z`);
  const existing = await db.declineThreshold.findFirst({
    where: { key: input.key, effectiveFrom },
    select: { id: true },
  });
  if (existing) {
    await db.declineThreshold.update({
      where: { id: existing.id },
      data: { value: input.value, note: input.note },
    });
  } else {
    await db.declineThreshold.create({
      data: { organizationId, key: input.key, value: input.value, effectiveFrom, note: input.note },
    });
  }
}
