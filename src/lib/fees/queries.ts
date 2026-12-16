import type { ScopedDb } from "@/lib/db/scoped";
import { feeParameterHistory, inForce } from "./parameters";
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
