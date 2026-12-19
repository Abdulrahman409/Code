import { z } from "zod";
import type { ScenarioKey } from "@/generated/prisma/client";
import type { ScopedDb } from "@/lib/db/scoped";
import { fromDbDate } from "@/lib/leases/dates";
import { requiredDate } from "@/lib/leases/schemas";
import { optionalText } from "@/lib/register/schemas";

/**
 * Settings for improvement scenarios (after-pilot item 7): the discount rate
 * for net present value and the number of years a scenario runs over. Kept
 * like the fee values: each with an effective date, a new value never
 * overwrites the old one, and the value in force on a day is the latest one
 * dated on or before it. Saving a value for a key and date that already has
 * one corrects it.
 */

export const SCENARIO_KEYS = [
  "DISCOUNT_RATE_PERCENT",
  "HORIZON_YEARS",
] as const satisfies readonly ScenarioKey[];

/** Starting values agreed on 19 December 2026, given to every new company. */
export const STARTING_SCENARIO_SETTINGS: Record<ScenarioKey, string> = {
  DISCOUNT_RATE_PERCENT: "8",
  HORIZON_YEARS: "5",
};
const STARTING_FROM = "2026-01-01";

/** Rows holding the starting values for a new company. */
export function startingScenarioSettings(organizationId: string) {
  return SCENARIO_KEYS.map((key) => ({
    organizationId,
    key,
    value: STARTING_SCENARIO_SETTINGS[key],
    effectiveFrom: new Date(`${STARTING_FROM}T00:00:00Z`),
  }));
}

/** The longest horizon a scenario may run over. */
export const MAX_HORIZON_YEARS = 30;

const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

export const scenarioSettingSchema = z
  .object({
    key: z.enum(SCENARIO_KEYS, { message: "err.required" }),
    value: z.string({ message: "err.required" }).trim().min(1, { message: "err.required" }),
    effectiveFrom: requiredDate,
    note: optionalText(200),
  })
  .superRefine((v, ctx) => {
    const bad = (message: string) => ctx.addIssue({ code: "custom", path: ["value"], message });
    if (v.key === "HORIZON_YEARS") {
      const n = Number(v.value);
      if (!/^\d{1,2}$/.test(v.value) || n < 1 || n > MAX_HORIZON_YEARS) bad("err.years");
    } else if (!PERCENT.test(v.value) || Number(v.value) > 100) {
      bad("err.percent");
    }
  });

export type ScenarioSettingInput = z.infer<typeof scenarioSettingSchema>;

export type ScenarioSettingRow = {
  id: string;
  key: ScenarioKey;
  value: string;
  effectiveFrom: string;
  note: string | null;
};

/** Every stored value, newest date first within each key. */
export async function scenarioSettingHistory(db: ScopedDb): Promise<ScenarioSettingRow[]> {
  const rows = await db.scenarioSetting.findMany({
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
export function scenarioSettingsInForce(
  rows: ScenarioSettingRow[],
  day: string,
): ScenarioSettingRow[] {
  const best = new Map<ScenarioKey, ScenarioSettingRow>();
  for (const row of rows) {
    if (row.effectiveFrom > day) continue;
    const seen = best.get(row.key);
    if (!seen || row.effectiveFrom > seen.effectiveFrom) best.set(row.key, row);
  }
  return SCENARIO_KEYS.flatMap((k) => (best.has(k) ? [best.get(k)!] : []));
}

/** Where each stored value stands on a day: in force, not yet in force, or replaced. */
export function scenarioSettingStanding(rows: ScenarioSettingRow[], day: string) {
  const current = new Set(scenarioSettingsInForce(rows, day).map((r) => r.id));
  return (row: ScenarioSettingRow): "inForce" | "upcoming" | "replaced" =>
    current.has(row.id) ? "inForce" : row.effectiveFrom > day ? "upcoming" : "replaced";
}

/** The discount rate and horizon in force, or null for a key with no value. */
export function scenarioTerms(rows: ScenarioSettingRow[]) {
  const get = (k: ScenarioKey) => {
    const r = rows.find((x) => x.key === k);
    return r ? Number(r.value) : null;
  };
  return { discountRatePercent: get("DISCOUNT_RATE_PERCENT"), horizonYears: get("HORIZON_YEARS") };
}

export async function saveScenarioSetting(
  db: ScopedDb,
  organizationId: string,
  input: ScenarioSettingInput,
) {
  const effectiveFrom = new Date(`${input.effectiveFrom}T00:00:00Z`);
  const existing = await db.scenarioSetting.findFirst({
    where: { key: input.key, effectiveFrom },
    select: { id: true },
  });
  if (existing) {
    await db.scenarioSetting.update({
      where: { id: existing.id },
      data: { value: input.value, note: input.note },
    });
  } else {
    await db.scenarioSetting.create({
      data: { organizationId, key: input.key, value: input.value, effectiveFrom, note: input.note },
    });
  }
}
