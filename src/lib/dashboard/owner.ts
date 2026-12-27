import type { ClassificationStatus } from "@/generated/prisma/client";
import { classificationReport } from "@/lib/classification/service";
import type { ScopedDb } from "@/lib/db/scoped";
import { plotValueHalalas } from "@/lib/fees/white-land";
import type { DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { ASSET_TYPES } from "@/lib/register/schemas";
import { WHOLE, type ShareLens } from "@/lib/shares/lens";

/**
 * The owner dashboard (FR-17), decided 16 December 2026:
 * - Approved assets only. Count by type, total market value and units let today.
 * - Market value: buildings and warehouses use their market value field; land
 *   uses area x price per m2, the same value as the white land fee. An asset
 *   without a value is counted as missing, never as zero.
 * - Losses are unpaid rent only (nothing estimated). Fees are shown apart:
 *   the page leads with two figures, arrears due and expected yearly fees,
 *   and no combined total (decided 27 December 2026).
 * - Top ten actions: the classification ranking by value at risk, leaving out
 *   assets with nothing at risk.
 * - Where the money is lost, by cause, largest first: unpaid rent in the age
 *   bands of the arrears screens (up to 90 days, 91 to 365, over a year),
 *   the white land fee and the vacant fee estimate.
 */

export type AssetType = (typeof ASSET_TYPES)[number];

export type ValueInput =
  | { type: "LAND"; areaSqm: string | null; pricePerSqm: string | null }
  | { type: Exclude<AssetType, "LAND">; marketValue: string | null };

/** The asset's market value in halalas, or null when it is not recorded. */
export function assetValueHalalas(input: ValueInput): number | null {
  if (input.type === "LAND") {
    if (input.areaSqm === null || input.pricePerSqm === null) return null;
    return plotValueHalalas(input.areaSqm, input.pricePerSqm);
  }
  return input.marketValue === null ? null : toHalalas(input.marketValue);
}

export type DashboardAsset = {
  assetId: string;
  code: string;
  /** What the owner calls the property; many records have only a district. */
  name: string | null;
  district: string | null;
  type: AssetType;
  ownerName: string;
  /** The viewer's parts of a co-owned property; its amounts are this share. */
  share: { parts: number; total: number } | null;
  status: ClassificationStatus | null;
  proposedAction: string | null;
  arrearsHalalas: number;
  arrearsAgeing: { upTo90: number; upTo365: number; over365: number };
  whiteLandFeeHalalas: number;
  vacantFeeHalalas: number;
  valueAtRiskHalalas: number;
  unitCount: number;
  vacantUnitCount: number;
  valueHalalas: number | null;
};

export const TOP_ACTIONS = 10;

export const CAUSES = ["rentUpTo90", "rentUpTo365", "rentOver365", "whiteLand", "vacant"] as const;
export type Cause = (typeof CAUSES)[number];

/** Adds up the approved assets. `assets` must already be ranked by value at risk. */
export function summarize(assets: DashboardAsset[]) {
  const byType = Object.fromEntries(ASSET_TYPES.map((t) => [t, 0])) as Record<AssetType, number>;
  let valueHalalas = 0;
  let missingValue = 0;
  let units = 0;
  let letUnits = 0;
  let arrearsHalalas = 0;
  let whiteLandFeeHalalas = 0;
  let vacantFeeHalalas = 0;
  const rent = { upTo90: 0, upTo365: 0, over365: 0 };
  for (const a of assets) {
    rent.upTo90 += a.arrearsAgeing.upTo90;
    rent.upTo365 += a.arrearsAgeing.upTo365;
    rent.over365 += a.arrearsAgeing.over365;
    byType[a.type] += 1;
    if (a.valueHalalas === null) missingValue += 1;
    else valueHalalas += a.valueHalalas;
    units += a.unitCount;
    letUnits += a.unitCount - a.vacantUnitCount;
    arrearsHalalas += a.arrearsHalalas;
    whiteLandFeeHalalas += a.whiteLandFeeHalalas;
    vacantFeeHalalas += a.vacantFeeHalalas;
  }
  const amounts: Record<Cause, number> = {
    rentUpTo90: rent.upTo90,
    rentUpTo365: rent.upTo365,
    rentOver365: rent.over365,
    whiteLand: whiteLandFeeHalalas,
    vacant: vacantFeeHalalas,
  };
  // Largest first; equal amounts keep the fixed order above.
  const causes = CAUSES.map((cause) => ({ cause, halalas: amounts[cause] })).sort(
    (x, y) => y.halalas - x.halalas || CAUSES.indexOf(x.cause) - CAUSES.indexOf(y.cause),
  );
  return {
    assetCount: assets.length,
    causes,
    byType,
    valueHalalas,
    missingValue,
    units,
    letUnits,
    arrearsHalalas,
    whiteLandFeeHalalas,
    vacantFeeHalalas,
    /** The two yearly fee estimates together; never added to arrears on screen. */
    feesHalalas: whiteLandFeeHalalas + vacantFeeHalalas,
    atRiskHalalas: arrearsHalalas + whiteLandFeeHalalas + vacantFeeHalalas,
    topActions: assets.filter((a) => a.valueAtRiskHalalas > 0).slice(0, TOP_ACTIONS),
  };
}

/** One row per approved asset the user may see, ranked by value at risk. */
export async function dashboardAssets(db: ScopedDb, day: DateText, lens: ShareLens = WHOLE) {
  const [report, assets, land, warehouses, buildings, restHouses] = await Promise.all([
    classificationReport(db, day, undefined, lens),
    db.asset.findMany({
      where: { reviewStatus: "APPROVED" },
      select: { id: true, areaSqm: true },
    }),
    db.landDetails.findMany({ select: { assetId: true, pricePerSqm: true } }),
    db.warehouseDetails.findMany({ select: { assetId: true, marketValue: true } }),
    db.buildingDetails.findMany({ select: { assetId: true, marketValue: true } }),
    db.restHouseDetails.findMany({ select: { assetId: true, marketValue: true } }),
  ]);
  const text = (v: { toString(): string } | null | undefined) => (v == null ? null : v.toString());
  const area = new Map(assets.map((a) => [a.id, text(a.areaSqm)]));
  const price = new Map(land.map((l) => [l.assetId, text(l.pricePerSqm)]));
  const market = new Map(
    [...warehouses, ...buildings, ...restHouses].map((d) => [d.assetId, text(d.marketValue)]),
  );

  const rows: DashboardAsset[] = report.assets.map((a) => {
    const value = assetValueHalalas(
      a.type === "LAND"
        ? {
            type: "LAND",
            areaSqm: area.get(a.assetId) ?? null,
            pricePerSqm: price.get(a.assetId) ?? null,
          }
        : { type: a.type, marketValue: market.get(a.assetId) ?? null },
    );
    return {
      assetId: a.assetId,
      code: a.code,
      name: a.name,
      district: a.district,
      type: a.type,
      ownerName: a.ownerName,
      share: a.share,
      status: a.status,
      proposedAction: a.proposedAction,
      arrearsHalalas: a.arrearsHalalas,
      arrearsAgeing: a.arrearsAgeing,
      whiteLandFeeHalalas: a.whiteLandFeeHalalas,
      vacantFeeHalalas: a.vacantFeeHalalas,
      valueAtRiskHalalas: a.valueAtRiskHalalas,
      unitCount: a.unitCount,
      vacantUnitCount: a.vacantUnitCount,
      valueHalalas: value === null ? null : lens.part(a.assetId, value),
    };
  });
  return { rows, awaitingApproval: report.awaitingApproval };
}

/** Everything the owner page shows, for the assets the user may see. */
export async function ownerDashboard(db: ScopedDb, day: DateText, lens: ShareLens = WHOLE) {
  const { rows, awaitingApproval } = await dashboardAssets(db, day, lens);
  return { ...summarize(rows), awaitingApproval };
}
