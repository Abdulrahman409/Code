import type { ClassificationStatus } from "@/generated/prisma/client";
import { classificationReport } from "@/lib/classification/service";
import type { ScopedDb } from "@/lib/db/scoped";
import { plotValueHalalas } from "@/lib/fees/white-land";
import type { DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";

/**
 * The owner dashboard (FR-17), decided 16 December 2026:
 * - Approved assets only. Count by type, total market value and units let today.
 * - Market value: buildings and warehouses use their market value field; land
 *   uses area x price per m2, the same value as the white land fee. An asset
 *   without a value is counted as missing, never as zero.
 * - Losses are unpaid rent only (nothing estimated). Fees are shown apart.
 * - Top ten actions: the classification ranking by value at risk, leaving out
 *   assets with nothing at risk.
 */

export type AssetType = "LAND" | "WAREHOUSE" | "BUILDING";

export type ValueInput =
  | { type: "LAND"; areaSqm: string | null; pricePerSqm: string | null }
  | { type: "WAREHOUSE" | "BUILDING"; marketValue: string | null };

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
  type: AssetType;
  ownerName: string;
  status: ClassificationStatus | null;
  proposedAction: string | null;
  arrearsHalalas: number;
  whiteLandFeeHalalas: number;
  vacantFeeHalalas: number;
  valueAtRiskHalalas: number;
  unitCount: number;
  vacantUnitCount: number;
  valueHalalas: number | null;
};

export const TOP_ACTIONS = 10;

/** Adds up the approved assets. `assets` must already be ranked by value at risk. */
export function summarize(assets: DashboardAsset[]) {
  const byType: Record<AssetType, number> = { LAND: 0, WAREHOUSE: 0, BUILDING: 0 };
  let valueHalalas = 0;
  let missingValue = 0;
  let units = 0;
  let letUnits = 0;
  let arrearsHalalas = 0;
  let whiteLandFeeHalalas = 0;
  let vacantFeeHalalas = 0;
  for (const a of assets) {
    byType[a.type] += 1;
    if (a.valueHalalas === null) missingValue += 1;
    else valueHalalas += a.valueHalalas;
    units += a.unitCount;
    letUnits += a.unitCount - a.vacantUnitCount;
    arrearsHalalas += a.arrearsHalalas;
    whiteLandFeeHalalas += a.whiteLandFeeHalalas;
    vacantFeeHalalas += a.vacantFeeHalalas;
  }
  return {
    assetCount: assets.length,
    byType,
    valueHalalas,
    missingValue,
    units,
    letUnits,
    arrearsHalalas,
    whiteLandFeeHalalas,
    vacantFeeHalalas,
    atRiskHalalas: arrearsHalalas + whiteLandFeeHalalas + vacantFeeHalalas,
    topActions: assets.filter((a) => a.valueAtRiskHalalas > 0).slice(0, TOP_ACTIONS),
  };
}

/** Everything the owner page shows, for the assets the user may see. */
export async function ownerDashboard(db: ScopedDb, day: DateText) {
  const [report, assets, land, warehouses, buildings] = await Promise.all([
    classificationReport(db, day),
    db.asset.findMany({
      where: { reviewStatus: "APPROVED" },
      select: { id: true, areaSqm: true },
    }),
    db.landDetails.findMany({ select: { assetId: true, pricePerSqm: true } }),
    db.warehouseDetails.findMany({ select: { assetId: true, marketValue: true } }),
    db.buildingDetails.findMany({ select: { assetId: true, marketValue: true } }),
  ]);
  const text = (v: { toString(): string } | null | undefined) => (v == null ? null : v.toString());
  const area = new Map(assets.map((a) => [a.id, text(a.areaSqm)]));
  const price = new Map(land.map((l) => [l.assetId, text(l.pricePerSqm)]));
  const market = new Map(
    [...warehouses, ...buildings].map((d) => [d.assetId, text(d.marketValue)]),
  );

  const rows: DashboardAsset[] = report.assets.map((a) => ({
    assetId: a.assetId,
    code: a.code,
    type: a.type,
    ownerName: a.ownerName,
    status: a.status,
    proposedAction: a.proposedAction,
    arrearsHalalas: a.arrearsHalalas,
    whiteLandFeeHalalas: a.whiteLandFeeHalalas,
    vacantFeeHalalas: a.vacantFeeHalalas,
    valueAtRiskHalalas: a.valueAtRiskHalalas,
    unitCount: a.unitCount,
    vacantUnitCount: a.vacantUnitCount,
    valueHalalas: assetValueHalalas(
      a.type === "LAND"
        ? {
            type: "LAND",
            areaSqm: area.get(a.assetId) ?? null,
            pricePerSqm: price.get(a.assetId) ?? null,
          }
        : { type: a.type, marketValue: market.get(a.assetId) ?? null },
    ),
  }));
  return { ...summarize(rows), awaitingApproval: report.awaitingApproval };
}
