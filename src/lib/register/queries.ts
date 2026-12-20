import type { ScopedDb } from "@/lib/db/scoped";
import { todayInRiyadh } from "@/lib/leases/dates";

/**
 * Priority categories the organization has white land rates for, as of today,
 * per city (item 13). The forms offer the chosen city's categories, so a
 * category always maps to a rate; a city with none takes a typed number.
 */
export async function priorityCategories(db: ScopedDb): Promise<Record<string, number[]>> {
  const rows = await db.feeParameter.findMany({
    where: {
      key: "WHITE_LAND_RATE",
      // Dates are stored as UTC midnight: compare with today's date in Riyadh,
      // so a rate that starts today is offered from 00:00 local time, not 03:00.
      effectiveFrom: { lte: new Date(`${todayInRiyadh()}T00:00:00Z`) },
      priorityCategory: { not: null },
    },
    select: { city: true, priorityCategory: true },
    distinct: ["city", "priorityCategory"],
    orderBy: [{ city: "asc" }, { priorityCategory: "asc" }],
  });
  const byCity: Record<string, number[]> = {};
  for (const r of rows) (byCity[r.city] ??= []).push(r.priorityCategory as number);
  return byCity;
}

/** Choices for the asset form: owners, agents and reviewers in the user's scope. */
export async function assetFormChoices(db: ScopedDb) {
  const [owners, agents, reviewers, categories] = await Promise.all([
    db.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.agent.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.user.findMany({
      where: { role: "REVIEWER", active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    priorityCategories(db),
  ]);
  return { owners, agents, reviewers, categories };
}

/**
 * The register tree: owner, then asset, then unit (FR-01).
 * Each level is read separately through the scoped client, so every level
 * respects the user's scope.
 */
export async function registerTree(db: ScopedDb, showEmptyOwners: boolean) {
  const [owners, assets, units] = await Promise.all([
    db.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.asset.findMany({
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        city: true,
        district: true,
        reviewStatus: true,
        ownerId: true,
      },
    }),
    db.unit.findMany({
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        type: true,
        occupancy: true,
        vacancyStartDate: true,
        assetId: true,
      },
    }),
  ]);
  return owners
    .map((owner) => ({
      ...owner,
      assets: assets
        .filter((a) => a.ownerId === owner.id)
        .map((a) => ({ ...a, units: units.filter((u) => u.assetId === a.id) })),
    }))
    .filter((o) => showEmptyOwners || o.assets.length > 0);
}
