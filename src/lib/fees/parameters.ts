import { z } from "zod";
import type { FeeParameterKey } from "@/generated/prisma/client";
import type { ScopedDb } from "@/lib/db/scoped";
import { fromDbDate } from "@/lib/leases/dates";
import { requiredDate } from "@/lib/leases/schemas";
import { CITY_IDS, DEFAULT_CITY } from "@/lib/cities/list";
import { optionalInt, optionalText } from "@/lib/register/schemas";

/**
 * Fee parameters: white land rates per priority category, the land threshold,
 * the vacant property fee rate (an estimate until it is announced) and the
 * months after which a building is legally vacant. Each value has an effective
 * date. A new value never overwrites the old one; the value in force on a day
 * is the latest one whose date is on or before that day. Saving a value for a
 * key, category and date that already has one corrects that value.
 *
 * Every value belongs to a city (after-pilot item 13): the white land rates
 * and threshold, the vacant fee rate and the legal vacancy period of one city
 * never apply to another. Values set before cities arrived are Riyadh's.
 */

export const FEE_KEYS = [
  "WHITE_LAND_RATE",
  "WHITE_LAND_THRESHOLD_SQM",
  "VACANT_FEE_RATE",
  "LEGAL_VACANCY_MONTHS",
] as const satisfies readonly FeeParameterKey[];

const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;
const AREA = /^\d{1,12}(\.\d{1,2})?$/;

export const feeParameterSchema = z
  .object({
    key: z.enum(FEE_KEYS, { message: "err.required" }),
    // The settings form sends the city from step 2 of item 13; until then, Riyadh.
    city: z.enum(CITY_IDS, { message: "err.required" }).default(DEFAULT_CITY),
    priorityCategory: optionalInt(0, 99),
    value: z.string({ message: "err.required" }).trim().min(1, { message: "err.required" }),
    effectiveFrom: requiredDate,
    note: optionalText(200),
  })
  .superRefine((v, ctx) => {
    const bad = (message: string, path = "value") =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (v.key === "WHITE_LAND_RATE" && v.priorityCategory === null) {
      bad("err.required", "priorityCategory");
    }
    if (v.key === "WHITE_LAND_RATE" || v.key === "VACANT_FEE_RATE") {
      if (!PERCENT.test(v.value) || Number(v.value) > 100) bad("err.percent");
    } else if (v.key === "WHITE_LAND_THRESHOLD_SQM") {
      if (!AREA.test(v.value) || Number(v.value) <= 0) bad("err.area");
    } else if (!/^\d{1,2}$/.test(v.value) || Number(v.value) < 1 || Number(v.value) > 12) {
      bad("err.months");
    }
  });

export type FeeParameterInput = z.infer<typeof feeParameterSchema>;

export type FeeParameterRow = {
  id: string;
  key: FeeParameterKey;
  city: string;
  priorityCategory: number | null;
  value: string;
  isEstimate: boolean;
  effectiveFrom: string;
  note: string | null;
};

/** Every stored value, newest date first within each key and category. */
export async function feeParameterHistory(db: ScopedDb): Promise<FeeParameterRow[]> {
  const rows = await db.feeParameter.findMany({
    orderBy: [
      { city: "asc" },
      { key: "asc" },
      { priorityCategory: "asc" },
      { effectiveFrom: "desc" },
    ],
    select: {
      id: true,
      key: true,
      city: true,
      priorityCategory: true,
      value: true,
      isEstimate: true,
      effectiveFrom: true,
      note: true,
    },
  });
  return rows.map((r) => ({
    ...r,
    value: r.value.toString(),
    effectiveFrom: fromDbDate(r.effectiveFrom),
  }));
}

/**
 * The value in force on a day for each city, key and category: the latest one
 * dated on or before that day. Keys with no value yet are left out.
 */
export function inForce(rows: FeeParameterRow[], day: string): FeeParameterRow[] {
  const best = new Map<string, FeeParameterRow>();
  for (const row of rows) {
    if (row.effectiveFrom > day) continue;
    const id = `${row.city}:${row.key}:${row.priorityCategory ?? ""}`;
    const seen = best.get(id);
    if (!seen || row.effectiveFrom > seen.effectiveFrom) best.set(id, row);
  }
  return [...best.values()];
}

/** Values in force on a day, grouped by city. A city with nothing in force is absent. */
export function inForceByCity(rows: FeeParameterRow[], day: string) {
  const byCity = new Map<string, FeeParameterRow[]>();
  for (const row of inForce(rows, day)) {
    byCity.set(row.city, [...(byCity.get(row.city) ?? []), row]);
  }
  return byCity;
}

export async function saveFeeParameter(
  db: ScopedDb,
  organizationId: string,
  input: FeeParameterInput,
) {
  const priorityCategory = input.key === "WHITE_LAND_RATE" ? input.priorityCategory : null;
  const effectiveFrom = new Date(`${input.effectiveFrom}T00:00:00Z`);
  const data = {
    value: input.value,
    // The vacant fee rate is not announced yet, so it is always an estimate.
    isEstimate: input.key === "VACANT_FEE_RATE",
    note: input.note,
  };
  const existing = await db.feeParameter.findFirst({
    where: { key: input.key, city: input.city, priorityCategory, effectiveFrom },
    select: { id: true },
  });
  if (existing) {
    await db.feeParameter.update({ where: { id: existing.id }, data });
  } else {
    await db.feeParameter.create({
      data: {
        organizationId,
        key: input.key,
        city: input.city,
        priorityCategory,
        effectiveFrom,
        ...data,
      },
    });
  }
}

/** Where each stored value stands on a day: in force, not yet in force, or replaced. */
export function standing(rows: FeeParameterRow[], day: string) {
  const current = new Set(inForce(rows, day).map((r) => r.id));
  return (row: FeeParameterRow): "inForce" | "upcoming" | "replaced" =>
    current.has(row.id) ? "inForce" : row.effectiveFrom > day ? "upcoming" : "replaced";
}
