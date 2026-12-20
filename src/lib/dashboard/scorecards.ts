import type { ScopedDb } from "@/lib/db/scoped";
import { fromDbDate, type DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { occupancyByUnit } from "@/lib/leases/queries";
import { shortTermOn } from "@/lib/shortterm/occupancy";

/**
 * Agent scorecards (FR-16), decided 16 December 2026. Each card covers the
 * agent's approved assets:
 * - Collection: collected / due, for instalments due from 1 January of this
 *   year to today, with the unpaid amount.
 * - Vacancy: vacant units / all units today, on buildings and warehouses.
 * - Data completeness: the share of assets with nothing missing for the
 *   figures. Land needs area, priority category and price per m2; buildings
 *   and warehouses need a market value, at least one unit, and a start date
 *   for every vacant unit.
 */

/** Whole percent; 0 and 100 only when exact. */
export function shown(percent: number | null): number | null {
  if (percent === null) return null;
  const r = Math.round(percent);
  if (r === 0 && percent > 0) return 1;
  if (r === 100 && percent < 100) return 99;
  return r;
}

export type Instalment = { dueDate: DateText; amountDue: number; amountCollected: number };

/** Instalments due from 1 January of `today`'s year up to today. */
export function collection(lines: Instalment[], today: DateText) {
  const from = `${today.slice(0, 4)}-01-01`;
  let dueHalalas = 0;
  let collectedHalalas = 0;
  for (const l of lines) {
    if (l.dueDate < from || l.dueDate > today) continue;
    dueHalalas += l.amountDue;
    // An overpaid instalment does not cover another one.
    collectedHalalas += Math.min(l.amountCollected, l.amountDue);
  }
  return {
    dueHalalas,
    collectedHalalas,
    unpaidHalalas: dueHalalas - collectedHalalas,
    ratePercent: dueHalalas === 0 ? null : (collectedHalalas / dueHalalas) * 100,
  };
}

export type MissingField =
  "areaSqm" | "priorityCategory" | "pricePerSqm" | "marketValue" | "units" | "vacancyStartDate";

export type CompletenessInput =
  | {
      type: "LAND";
      areaSqm: string | null;
      priorityCategory: number | null;
      pricePerSqm: string | null;
    }
  | {
      type: "WAREHOUSE" | "BUILDING" | "REST_HOUSE";
      marketValue: string | null;
      units: { code: string; vacant: boolean; vacancyStartDate: DateText | null }[];
    };

/** What is missing for the figures, in a fixed order; empty when complete. */
export function missingFields(a: CompletenessInput): MissingField[] {
  const missing: MissingField[] = [];
  if (a.type === "LAND") {
    if (a.areaSqm === null) missing.push("areaSqm");
    if (a.priorityCategory === null) missing.push("priorityCategory");
    if (a.pricePerSqm === null) missing.push("pricePerSqm");
    return missing;
  }
  if (a.marketValue === null) missing.push("marketValue");
  if (a.units.length === 0) missing.push("units");
  if (a.units.some((u) => u.vacant && u.vacancyStartDate === null))
    missing.push("vacancyStartDate");
  return missing;
}

export type CardAsset = {
  code: string;
  instalments: Instalment[];
  unitCount: number;
  vacantUnitCount: number;
  missing: MissingField[];
};

/** One agent's card from their approved assets. */
export function scorecard(assets: CardAsset[], today: DateText) {
  const units = assets.reduce((n, a) => n + a.unitCount, 0);
  const vacant = assets.reduce((n, a) => n + a.vacantUnitCount, 0);
  const complete = assets.filter((a) => a.missing.length === 0).length;
  return {
    assetCount: assets.length,
    collection: collection(
      assets.flatMap((a) => a.instalments),
      today,
    ),
    units,
    vacantUnits: vacant,
    vacancyPercent: units === 0 ? null : (vacant / units) * 100,
    completeAssets: complete,
    completenessPercent: assets.length === 0 ? null : (complete / assets.length) * 100,
    incomplete: assets
      .filter((a) => a.missing.length > 0)
      .map((a) => ({ code: a.code, missing: a.missing })),
  };
}

export type Scorecard = ReturnType<typeof scorecard> & { agentId: string; name: string };

/** A card for every agent, by name, and the approved assets that have no agent. */
export async function agentScorecards(db: ScopedDb, today: DateText) {
  const [agents, assets, land, warehouses, buildings, restHouses] = await Promise.all([
    db.agent.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.asset.findMany({
      where: { reviewStatus: "APPROVED" },
      select: { id: true, code: true, type: true, agentId: true, areaSqm: true },
      orderBy: { code: "asc" },
    }),
    db.landDetails.findMany({
      select: { assetId: true, priorityCategory: true, pricePerSqm: true },
    }),
    db.warehouseDetails.findMany({ select: { assetId: true, marketValue: true } }),
    db.buildingDetails.findMany({ select: { assetId: true, marketValue: true } }),
    db.restHouseDetails.findMany({ select: { assetId: true, marketValue: true } }),
  ]);
  const ids = assets.map((a) => a.id);
  const units = await db.unit.findMany({
    where: { assetId: { in: ids } },
    select: { id: true, code: true, assetId: true, occupancy: true, vacancyStartDate: true },
  });
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { id: true, unitId: true },
  });
  const [payments, occupancy] = await Promise.all([
    db.payment.findMany({
      where: { leaseId: { in: leases.map((l) => l.id) } },
      select: { leaseId: true, dueDate: true, amountDue: true, amountCollected: true },
    }),
    occupancyByUnit(db, units, today),
  ]);
  // Units let by the night are left out of vacancy (item 11).
  const nightly = await shortTermOn(
    db,
    units.map((u) => u.id),
    today,
  );

  const text = (v: { toString(): string } | null | undefined) => (v == null ? null : v.toString());
  const landBy = new Map(land.map((l) => [l.assetId, l]));
  const market = new Map(
    [...warehouses, ...buildings, ...restHouses].map((d) => [d.assetId, text(d.marketValue)]),
  );
  const unitAsset = new Map(units.map((u) => [u.id, u.assetId]));
  const leaseAsset = new Map(leases.map((l) => [l.id, unitAsset.get(l.unitId)]));
  const instalments = new Map<string, Instalment[]>();
  for (const p of payments) {
    const id = leaseAsset.get(p.leaseId);
    if (!id) continue;
    const line = {
      dueDate: fromDbDate(p.dueDate),
      amountDue: toHalalas(p.amountDue),
      amountCollected: toHalalas(p.amountCollected),
    };
    instalments.set(id, [...(instalments.get(id) ?? []), line]);
  }

  const byAgent = new Map<string, CardAsset[]>();
  let withoutAgent = 0;
  for (const a of assets) {
    if (!a.agentId) {
      withoutAgent += 1;
      continue;
    }
    const own = units
      .filter((u) => u.assetId === a.id && !nightly.has(u.id))
      .map((u) => {
        const o = occupancy.get(u.id);
        return {
          code: u.code,
          vacant: o?.occupancy === "VACANT",
          vacancyStartDate: o?.vacancyStartDate ?? null,
        };
      });
    const l = landBy.get(a.id);
    const missing = missingFields(
      a.type === "LAND"
        ? {
            type: "LAND",
            areaSqm: text(a.areaSqm),
            priorityCategory: l?.priorityCategory ?? null,
            pricePerSqm: text(l?.pricePerSqm),
          }
        : { type: a.type, marketValue: market.get(a.id) ?? null, units: own },
    );
    const card: CardAsset = {
      code: a.code,
      instalments: instalments.get(a.id) ?? [],
      // Land has no units, so it never counts toward vacancy.
      unitCount: a.type === "LAND" ? 0 : own.length,
      vacantUnitCount: a.type === "LAND" ? 0 : own.filter((u) => u.vacant).length,
      missing,
    };
    byAgent.set(a.agentId, [...(byAgent.get(a.agentId) ?? []), card]);
  }

  const cards: Scorecard[] = agents.map((g) => ({
    agentId: g.id,
    name: g.name,
    ...scorecard(byAgent.get(g.id) ?? [], today),
  }));
  return { cards, withoutAgent };
}

/**
 * The printed scorecards' summary (design gap D20): the agents' figures
 * taken together, weighted by size, so a large portfolio counts for more
 * than a small one. Null when there is nothing to measure.
 */
export function allAgents(
  cards: Pick<
    Scorecard,
    "collection" | "units" | "vacantUnits" | "completeAssets" | "assetCount"
  >[],
) {
  const sum = (f: (c: (typeof cards)[number]) => number) => cards.reduce((n, c) => n + f(c), 0);
  const due = sum((c) => c.collection.dueHalalas);
  const units = sum((c) => c.units);
  const assets = sum((c) => c.assetCount);
  return {
    collectionPercent: due === 0 ? null : (sum((c) => c.collection.collectedHalalas) / due) * 100,
    vacancyPercent: units === 0 ? null : (sum((c) => c.vacantUnits) / units) * 100,
    completenessPercent: assets === 0 ? null : (sum((c) => c.completeAssets) / assets) * 100,
  };
}
