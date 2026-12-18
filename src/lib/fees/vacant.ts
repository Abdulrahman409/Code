import { addMonths, type DateText } from "@/lib/leases/dates";
import type { Occupancy } from "@/lib/leases/arrears";
import { CENTS, RATE_SCALE, divideRounded, scaled, toNumber } from "./decimal";
import type { FeeParameterRow } from "./parameters";

/**
 * Vacant property fee estimate (Phase 7 step 3). Pure functions, checked by
 * hand in tests/unit/vacant-fee.test.ts.
 *
 * Rules agreed on 16 December 2026:
 * - Buildings only; warehouses never get this fee.
 * - Only approved buildings. A building waiting for review has no fee.
 * - The fee is due only when every unit of the building has been vacant for
 *   the legal vacancy period in the fee settings or more (FR-13, confirmed
 *   16 December 2026: 6 months or more). A partly let
 *   building pays nothing.
 * - The yearly fee is the vacant fee rate times the building's market value,
 *   at the values in force on the day asked for. The rate is an estimate.
 * - A vacant unit with no vacancy start date (never leased, none entered),
 *   a building with no units, or a building with no market value shows as
 *   missing data and gets no fee. Nothing is guessed.
 *
 * - The rate and the legal period are set per city (after-pilot item 13,
 *   18 December 2026). A building in a city with neither in force shows
 *   "no rates yet": no fee, left out of totals.
 *
 * Occupancy comes from leases as on the lease screens (unitOccupancy).
 */

export type BuildingInput = {
  assetId: string;
  code: string;
  ownerId: string;
  city: string;
  approved: boolean;
  /** numeric(14,2) as stored. */
  marketValue: string | null;
  units: { code: string; occupancy: Occupancy }[];
};

export type VacantMissing =
  | { field: "marketValue" }
  | { field: "units" }
  | { field: "vacancyStartDate"; unitCodes: string[] };

export type BuildingFee =
  | { assetId: string; code: string; status: "awaitingApproval" }
  | { assetId: string; code: string; status: "missingData"; missing: VacantMissing[] }
  /** At least one unit is let today. */
  | { assetId: string; code: string; status: "partlyLet"; letUnits: number; units: number }
  /** The city has no vacant fee values in force on the day. */
  | { assetId: string; code: string; status: "noCityRates" }
  /** The rate or the legal vacancy period is not set in the fee settings. */
  | { assetId: string; code: string; status: "noSettings" }
  /** Every unit is vacant, but not all for the full legal period yet. */
  | { assetId: string; code: string; status: "notYet"; dueFrom: DateText }
  | {
      assetId: string;
      code: string;
      status: "due";
      valueHalalas: number;
      ratePercent: string;
      feeHalalas: number;
    };

export type VacantSettings = {
  /** False when the city has neither a rate nor a legal period in force. */
  hasRates: boolean;
  ratePercent: string | null;
  rateIsEstimate: boolean;
  legalMonths: number | null;
};

/** The vacant fee rate and legal vacancy period in force, from rows already filtered with inForce(). */
export function vacantSettings(rowsInForce: FeeParameterRow[]): VacantSettings {
  const rate = rowsInForce.find((r) => r.key === "VACANT_FEE_RATE");
  const months = rowsInForce.find((r) => r.key === "LEGAL_VACANCY_MONTHS");
  return {
    hasRates: Boolean(rate || months),
    ratePercent: rate?.value ?? null,
    rateIsEstimate: rate?.isEstimate ?? true,
    legalMonths: months ? Number(months.value) : null,
  };
}

/** Yearly fee in halalas: market value (SAR, two decimals) times rate percent, rounded once. */
export function vacantFeeHalalas(marketValue: string, ratePercent: string): number {
  const product = scaled(marketValue, CENTS) * scaled(ratePercent, RATE_SCALE);
  return toNumber(divideRounded(product, BigInt(100) * RATE_SCALE));
}

/**
 * The first day a vacancy that started on `start` has lasted the full legal
 * period: vacant from 1 January with 6 months is legally vacant from 1 July.
 */
export function legallyVacantFrom(start: DateText, months: number): DateText {
  return addMonths(start, months);
}

export function buildingVacantFee(
  building: BuildingInput,
  settings: VacantSettings,
  today: DateText,
): BuildingFee {
  const base = { assetId: building.assetId, code: building.code };
  if (!building.approved) return { ...base, status: "awaitingApproval" };
  if (building.units.length === 0) {
    return { ...base, status: "missingData", missing: [{ field: "units" }] };
  }
  const let_ = building.units.filter((u) => u.occupancy.occupancy === "OCCUPIED").length;
  if (let_ > 0) {
    return { ...base, status: "partlyLet", letUnits: let_, units: building.units.length };
  }

  const missing: VacantMissing[] = [];
  if (building.marketValue === null) missing.push({ field: "marketValue" });
  const noStart = building.units
    .filter((u) => u.occupancy.vacancyStartDate === null)
    .map((u) => u.code);
  if (noStart.length > 0) missing.push({ field: "vacancyStartDate", unitCodes: noStart });
  if (missing.length > 0) return { ...base, status: "missingData", missing };

  if (!settings.hasRates) return { ...base, status: "noCityRates" };
  if (settings.ratePercent === null || settings.legalMonths === null) {
    return { ...base, status: "noSettings" };
  }
  // The building is due once its most recently vacated unit passes the period.
  const latestStart = building.units
    .map((u) => u.occupancy.vacancyStartDate!)
    .sort()
    .at(-1)!;
  const dueFrom = legallyVacantFrom(latestStart, settings.legalMonths);
  if (today < dueFrom) return { ...base, status: "notYet", dueFrom };

  return {
    ...base,
    status: "due",
    valueHalalas: toNumber(scaled(building.marketValue!, CENTS)),
    ratePercent: settings.ratePercent,
    feeHalalas: vacantFeeHalalas(building.marketValue!, settings.ratePercent),
  };
}
