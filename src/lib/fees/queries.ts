import type { ScopedDb } from "@/lib/db/scoped";
import { occupancyByUnit } from "@/lib/leases/queries";
import { shortTermOn } from "@/lib/shortterm/occupancy";
import { DEFAULT_CITY } from "@/lib/cities/list";
import { WHOLE, type ShareLens } from "@/lib/shares/lens";
import { feeParameterHistory, inForceByCity } from "./parameters";
import { buildingVacantFee, vacantSettings, type BuildingInput } from "./vacant";
import { whiteLandByOwnerCity, whiteLandSettings, type LandPlot } from "./white-land";

/**
 * White land fees for every owner in the user's scope, at the rates in force
 * on `day`. Used with the "reports:read" permission only: those roles see all
 * of an owner's land, so the owner total is complete.
 *
 * One row per owner and city: the threshold and rates are the city's own,
 * and land in different cities is never added together (item 13).
 *
 * Co-owned plots show "co-ownership rule pending" in their lead owner's
 * group, and are listed again in `coOwnedPending` for every holder: an owner
 * account reads only its own owner record, so a co-owner would not see the
 * lead owner's group. `lens` names the lead owner and the viewer's share.
 */
export async function whiteLandReport(
  db: ScopedDb,
  day: string,
  ownerId?: string,
  lens: ShareLens = WHOLE,
) {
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
      select: {
        id: true,
        code: true,
        ownerId: true,
        city: true,
        reviewStatus: true,
        areaSqm: true,
        shareTotal: true,
      },
    }),
    db.landDetails.findMany({
      select: { assetId: true, priorityCategory: true, pricePerSqm: true },
    }),
  ]);

  const byCity = inForceByCity(params, day);
  const settingsFor = (city: string) => whiteLandSettings(byCity.get(city) ?? []);
  const detailsByAsset = new Map(details.map((d) => [d.assetId, d]));
  const plots: LandPlot[] = assets.map((a) => {
    const d = detailsByAsset.get(a.id);
    return {
      assetId: a.id,
      code: a.code,
      ownerId: a.ownerId,
      city: a.city,
      approved: a.reviewStatus === "APPROVED",
      areaSqm: a.areaSqm?.toString() ?? null,
      pricePerSqm: d?.pricePerSqm?.toString() ?? null,
      priorityCategory: d?.priorityCategory ?? null,
      coOwned: a.shareTotal !== null,
    };
  });
  const groups = whiteLandByOwnerCity(plots, settingsFor);
  const ownerNames = new Map(owners.map((o) => [o.id, o.name]));
  const rows = owners.flatMap((o) =>
    groups
      .filter((g) => g.ownerId === o.id)
      .map(({ inputs, ...fees }) => ({
        ...fees,
        ownerName: o.name,
        // Each fee keeps the inputs it was worked out from, for display.
        plots: fees.plots.map((fee, i) => ({ ...fee, input: inputs[i] })),
      })),
  );

  return {
    owners: rows,
    /** The default city's threshold, for the page lead. */
    thresholdSqm: settingsFor(DEFAULT_CITY).thresholdSqm,
    totalFeeHalalas: rows.reduce((sum, r) => sum + r.totalFeeHalalas, 0),
    /** Plots left out of every total because their city has no rates yet. */
    noCityRates: rows.flatMap((r) =>
      r.plots
        .filter((p) => p.status === "noCityRates")
        .map((p) => ({ ...p, ownerName: r.ownerName, city: r.city })),
    ),
    /** Co-owned plots: no fee and left out of every total until the rule is confirmed. */
    coOwnedPending: groups.flatMap((g) =>
      g.plots
        .filter((p) => p.status === "coOwnedPending")
        .map((p) => ({
          assetId: p.assetId,
          code: p.code,
          status: "coOwnedPending" as const,
          city: g.city,
          ownerName: ownerNames.get(g.ownerId) ?? lens.name(g.ownerId) ?? "",
          share: lens.share(p.assetId),
        })),
    ),
  };
}

/**
 * Vacant property fee estimates for every building in the user's scope, at
 * the values in force on `day` (Phase 7 step 3). Same permission as above.
 * Each building uses its own city's rate and legal period (item 13).
 * Through `lens`, an owner account's fee on a co-owned building is its share.
 */
export async function vacantFeeReport(
  db: ScopedDb,
  day: string,
  assetId?: string,
  lens: ShareLens = WHOLE,
) {
  const [params, owners, assets] = await Promise.all([
    feeParameterHistory(db),
    db.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.asset.findMany({
      where: { type: "BUILDING", ...(assetId ? { id: assetId } : {}) },
      orderBy: { code: "asc" },
      select: { id: true, code: true, ownerId: true, city: true, reviewStatus: true },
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
  // A unit let by the night is in use, so its building is not wholly vacant.
  const nightly = await shortTermOn(
    db,
    units.map((u) => u.id),
    day,
  );
  const inUse = { occupancy: "OCCUPIED", vacancyStartDate: null, fromLeases: false } as const;
  const byCity = inForceByCity(params, day);
  const settingsByCity = new Map<string, ReturnType<typeof vacantSettings>>();
  const settingsFor = (city: string) => {
    if (!settingsByCity.has(city)) settingsByCity.set(city, vacantSettings(byCity.get(city) ?? []));
    return settingsByCity.get(city)!;
  };
  const value = new Map(details.map((d) => [d.assetId, d.marketValue?.toString() ?? null]));
  const ownerName = new Map(owners.map((o) => [o.id, o.name]));

  const buildings = assets.map((a) => {
    const input: BuildingInput = {
      assetId: a.id,
      code: a.code,
      ownerId: a.ownerId,
      city: a.city,
      approved: a.reviewStatus === "APPROVED",
      marketValue: value.get(a.id) ?? null,
      units: units
        .filter((u) => u.assetId === a.id)
        .map((u) => ({
          code: u.code,
          occupancy: nightly.has(u.id) ? inUse : occupancy.get(u.id)!,
        })),
    };
    const fee = buildingVacantFee(input, settingsFor(a.city), day);
    return {
      ...(fee.status === "due" ? { ...fee, feeHalalas: lens.part(a.id, fee.feeHalalas) } : fee),
      share: lens.share(a.id),
      city: a.city,
      ownerName: ownerName.get(a.ownerId) ?? lens.name(a.ownerId) ?? "",
      unitCount: input.units.length,
      marketValue: input.marketValue,
    };
  });

  return {
    buildings,
    /** The default city's values, for the page lead. */
    settings: settingsFor(DEFAULT_CITY),
    /** Each city's values, for the cities of the buildings shown. */
    settingsByCity: Object.fromEntries(settingsByCity),
    totalFeeHalalas: buildings.reduce((sum, b) => sum + (b.status === "due" ? b.feeHalalas : 0), 0),
  };
}
