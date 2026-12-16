import type { ScopedDb } from "@/lib/db/scoped";
import { occupancyByUnit } from "@/lib/leases/queries";
import { feeParameterHistory, inForce } from "./parameters";
import { buildingVacantFee, vacantSettings, type BuildingInput } from "./vacant";
import { ownerWhiteLandFees, whiteLandSettings, type LandPlot, type OwnerFees } from "./white-land";

/**
 * White land fees for every owner in the user's scope, at the rates in force
 * on `day`. Used with the "reports:read" permission only: those roles see all
 * of an owner's land, so the owner total is complete.
 */
export async function whiteLandReport(db: ScopedDb, day: string, ownerId?: string) {
  const [params, owners, assets, details] = await Promise.all([
    feeParameterHistory(db),
    db.owner.findMany({
      where: ownerId ? { id: ownerId } : {},
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    db.asset.findMany({
      where: { type: "LAND", ...(ownerId ? { ownerId } : {}) },
      orderBy: { code: "asc" },
      select: { id: true, code: true, ownerId: true, reviewStatus: true, areaSqm: true },
    }),
    db.landDetails.findMany({
      select: { assetId: true, priorityCategory: true, pricePerSqm: true },
    }),
  ]);

  const settings = whiteLandSettings(inForce(params, day));
  const detailsByAsset = new Map(details.map((d) => [d.assetId, d]));
  const plotsByOwner = new Map<string, LandPlot[]>();
  for (const a of assets) {
    const d = detailsByAsset.get(a.id);
    const plot: LandPlot = {
      assetId: a.id,
      code: a.code,
      ownerId: a.ownerId,
      approved: a.reviewStatus === "APPROVED",
      areaSqm: a.areaSqm?.toString() ?? null,
      pricePerSqm: d?.pricePerSqm?.toString() ?? null,
      priorityCategory: d?.priorityCategory ?? null,
    };
    plotsByOwner.set(a.ownerId, [...(plotsByOwner.get(a.ownerId) ?? []), plot]);
  }

  const rows = owners
    .filter((o) => plotsByOwner.has(o.id))
    .map((o) => {
      const plots = plotsByOwner.get(o.id)!;
      const fees = ownerWhiteLandFees(o.id, plots, settings);
      // Each fee keeps the inputs it was worked out from, for display.
      return {
        ...fees,
        ownerName: o.name,
        plots: fees.plots.map((fee, i) => ({ ...fee, input: plots[i] })),
      } satisfies OwnerFees & { ownerName: string };
    });

  return {
    owners: rows,
    thresholdSqm: settings.thresholdSqm,
    totalFeeHalalas: rows.reduce((sum, r) => sum + r.totalFeeHalalas, 0),
  };
}

/**
 * Vacant property fee estimates for every building in the user's scope, at
 * the values in force on `day` (Phase 7 step 3). Same permission as above.
 */
export async function vacantFeeReport(db: ScopedDb, day: string, assetId?: string) {
  const [params, owners, assets] = await Promise.all([
    feeParameterHistory(db),
    db.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.asset.findMany({
      where: { type: "BUILDING", ...(assetId ? { id: assetId } : {}) },
      orderBy: { code: "asc" },
      select: { id: true, code: true, ownerId: true, reviewStatus: true },
    }),
  ]);
  const ids = assets.map((a) => a.id);
  const [details, units] = await Promise.all([
    db.buildingDetails.findMany({
      where: { assetId: { in: ids } },
      select: { assetId: true, marketValue: true },
    }),
    db.unit.findMany({
      where: { assetId: { in: ids } },
      orderBy: { code: "asc" },
      select: { id: true, assetId: true, code: true, occupancy: true, vacancyStartDate: true },
    }),
  ]);
  const occupancy = await occupancyByUnit(db, units, day);
  const settings = vacantSettings(inForce(params, day));
  const value = new Map(details.map((d) => [d.assetId, d.marketValue?.toString() ?? null]));
  const ownerName = new Map(owners.map((o) => [o.id, o.name]));

  const buildings = assets.map((a) => {
    const input: BuildingInput = {
      assetId: a.id,
      code: a.code,
      ownerId: a.ownerId,
      approved: a.reviewStatus === "APPROVED",
      marketValue: value.get(a.id) ?? null,
      units: units
        .filter((u) => u.assetId === a.id)
        .map((u) => ({ code: u.code, occupancy: occupancy.get(u.id)! })),
    };
    return {
      ...buildingVacantFee(input, settings, day),
      ownerName: ownerName.get(a.ownerId) ?? "",
      unitCount: input.units.length,
      marketValue: input.marketValue,
    };
  });

  return {
    buildings,
    settings,
    totalFeeHalalas: buildings.reduce((sum, b) => sum + (b.status === "due" ? b.feeHalalas : 0), 0),
  };
}
