import { z } from "zod";
import { deny } from "@/lib/authz/guard";
import { InputError } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { TENANT_CATEGORIES, type TenantCategory } from "./tiles";

/**
 * Which job type each tenant tile becomes (design gaps D18). The portfolio
 * manager and the admin set it; a tile left empty is not shown to tenants.
 */

export type TileMapping = Record<TenantCategory, string | null>;

export async function tileMapping(db: ScopedDb): Promise<TileMapping> {
  const rows = await db.tenantTile.findMany({ select: { category: true, jobTypeId: true } });
  const byCategory = new Map(rows.map((r) => [r.category, r.jobTypeId]));
  return Object.fromEntries(
    TENANT_CATEGORIES.map((c) => [c, byCategory.get(c) ?? null]),
  ) as TileMapping;
}

export const tileMappingSchema = z.object(
  Object.fromEntries(TENANT_CATEGORIES.map((c) => [c, z.string().trim().default("")])) as Record<
    TenantCategory,
    z.ZodDefault<z.ZodString>
  >,
);
export type TileMappingInput = z.infer<typeof tileMappingSchema>;

export async function saveTileMapping(
  db: ScopedDb,
  organizationId: string,
  input: TileMappingInput,
) {
  const chosen = [...new Set(Object.values(input).filter(Boolean))];
  const found = await db.jobType.findMany({
    where: { id: { in: chosen } },
    select: { id: true, active: true },
  });
  // A job type the company does not have (another company's id) is refused and logged.
  if (found.length !== chosen.length) deny();
  const active = new Set(found.filter((j) => j.active).map((j) => j.id));
  const errors: Record<string, string> = {};
  for (const c of TENANT_CATEGORIES) {
    if (input[c] && !active.has(input[c])) errors[c] = "invalid";
  }
  if (Object.keys(errors).length) throw new InputError(errors);

  const existing = new Map(
    (await db.tenantTile.findMany({ select: { id: true, category: true, jobTypeId: true } })).map(
      (r) => [r.category, r],
    ),
  );
  for (const c of TENANT_CATEGORIES) {
    const row = existing.get(c);
    const jobTypeId = input[c];
    if (!jobTypeId) {
      if (row) await db.tenantTile.delete({ where: { id: row.id } });
    } else if (!row) {
      await db.tenantTile.create({ data: { organizationId, category: c, jobTypeId } });
    } else if (row.jobTypeId !== jobTypeId) {
      await db.tenantTile.update({ where: { id: row.id }, data: { jobTypeId } });
    }
  }
}
