import { CENTS, RATE_SCALE, divideRounded, scaled, toNumber } from "./decimal";
import type { FeeParameterRow } from "./parameters";

/**
 * White land fee (Phase 7 step 2). Pure functions, no database, so the rules
 * can be checked by hand in tests/unit/white-land.test.ts.
 *
 * Rules agreed on 16 December 2026:
 * - The yearly fee for a plot is its value times the rate for its priority
 *   zone, at the rates in force on the day asked for (today on screen).
 * - Value is area times the reviewed price per m2.
 * - The fee applies only when the owner's land, added together, reaches the
 *   area threshold: "not less than" 5,000 m2 in Article 7(4) of the executive
 *   regulation (Umm al-Qura, 22 August 2025), so exactly the threshold is
 *   charged (changed 16 December 2026; it was "over" before). Plots in every zone count toward that total, including
 *   zones whose rate is 0.
 * - Only approved land plots are used. A plot waiting for approval has no fee
 *   and does not count toward the total.
 * - A plot missing its area, zone or price shows as missing data, never as 0.
 *
 * - Rates, zones and the threshold are set per city, and the owner's land is
 *   added up within one city only (after-pilot item 13, 18 December 2026).
 *   In a city with no white land values in force, an approved plot with its
 *   data shows "no rates yet": no fee, left out of totals, never 0.
 * - A co-owned plot (shares recorded on the deed) shows "co-ownership rule
 *   pending": no fee, left out of totals and of the owner's counted area,
 *   never 0, until the regulation's rule for how co-owned land counts toward
 *   the threshold is confirmed (decided 19 December 2026).
 *
 * Rates and the threshold come from the fee settings table, never from code.
 * Amounts are whole halalas; the fee is rounded once, halves up.
 */

export type LandPlot = {
  assetId: string;
  code: string;
  ownerId: string;
  /** City id; all plots passed together must share it. */
  city: string;
  approved: boolean;
  /** Decimal strings as stored, numeric(14,2). */
  areaSqm: string | null;
  pricePerSqm: string | null;
  priorityCategory: number | null;
  /** True when the plot's shares are recorded (co-owned). */
  coOwned?: boolean;
};

export type MissingField = "areaSqm" | "priorityCategory" | "pricePerSqm";

export type PlotFee =
  | { assetId: string; code: string; status: "awaitingApproval" }
  /** Co-owned: the rule for co-owned land is not confirmed yet. */
  | { assetId: string; code: string; status: "coOwnedPending" }
  | { assetId: string; code: string; status: "missingData"; missing: MissingField[] }
  /** The city has no white land values in force on the day. */
  | { assetId: string; code: string; status: "noCityRates" }
  /** The zone has no rate in force on the day. */
  | { assetId: string; code: string; status: "noRate"; priorityCategory: number }
  /** The owner's total is under the threshold, or the threshold is not set. */
  | {
      assetId: string;
      code: string;
      status: "notDue";
      valueHalalas: number;
      ratePercent: string;
    }
  | {
      assetId: string;
      code: string;
      status: "due";
      valueHalalas: number;
      ratePercent: string;
      feeHalalas: number;
    };

export type OwnerFees = {
  ownerId: string;
  city: string;
  /** False when the city has no white land values in force on the day. */
  cityHasRates: boolean;
  /** Approved land with a known area, in m2, as a decimal string. */
  countedAreaSqm: string;
  /** Approved plots with no area: the total may be too low. */
  plotsWithoutArea: number;
  awaitingApproval: number;
  /** Approved co-owned plots, left out of the counted area. */
  coOwnedPending: number;
  /** null when no threshold is in force on the day. */
  thresholdSqm: string | null;
  meetsThreshold: boolean;
  totalFeeHalalas: number;
  plots: PlotFee[];
};

/** The rate and threshold in force, from rows already filtered with inForce(). */
export type WhiteLandSettings = ReturnType<typeof whiteLandSettings>;

export function whiteLandSettings(rowsInForce: FeeParameterRow[]) {
  const rates = new Map<number, string>();
  let thresholdSqm: string | null = null;
  for (const row of rowsInForce) {
    if (row.key === "WHITE_LAND_RATE" && row.priorityCategory !== null) {
      rates.set(row.priorityCategory, row.value);
    } else if (row.key === "WHITE_LAND_THRESHOLD_SQM") {
      thresholdSqm = row.value;
    }
  }
  return { rates, thresholdSqm, hasRates: rates.size > 0 || thresholdSqm !== null };
}

/** Plot value in halalas: area (m2, two decimals) times price per m2 (SAR, two decimals). */
export function plotValueHalalas(areaSqm: string, pricePerSqm: string): number {
  return toNumber(divideRounded(scaled(areaSqm, CENTS) * scaled(pricePerSqm, CENTS), CENTS));
}

/** Yearly fee in halalas for one plot: area x price x rate percent, rounded once. */
export function plotFeeHalalas(areaSqm: string, pricePerSqm: string, ratePercent: string): number {
  const product =
    scaled(areaSqm, CENTS) * scaled(pricePerSqm, CENTS) * scaled(ratePercent, RATE_SCALE);
  // area cents x price halalas / 100 gives halalas; the rate is percent x 10,000.
  return toNumber(divideRounded(product, CENTS * BigInt(100) * RATE_SCALE));
}

function missingFields(plot: LandPlot): MissingField[] {
  const missing: MissingField[] = [];
  if (plot.areaSqm === null) missing.push("areaSqm");
  if (plot.priorityCategory === null) missing.push("priorityCategory");
  if (plot.pricePerSqm === null) missing.push("pricePerSqm");
  return missing;
}

function formatArea(cents: bigint): string {
  const whole = cents / CENTS;
  const fraction = (cents % CENTS).toString().padStart(2, "0");
  return `${whole}.${fraction}`;
}

/** Fees for one owner's land plots in one city, in the order given. */
export function ownerWhiteLandFees(
  ownerId: string,
  plots: LandPlot[],
  settings: ReturnType<typeof whiteLandSettings>,
): OwnerFees {
  const approved = plots.filter((p) => p.approved);
  const counted = approved.filter((p) => !p.coOwned);
  const countedCents = counted.reduce(
    (sum, p) => (p.areaSqm === null ? sum : sum + scaled(p.areaSqm, CENTS)),
    BigInt(0),
  );
  const meetsThreshold =
    settings.thresholdSqm !== null && countedCents >= scaled(settings.thresholdSqm, CENTS);

  let total = 0;
  const fees: PlotFee[] = plots.map((plot) => {
    const base = { assetId: plot.assetId, code: plot.code };
    if (!plot.approved) return { ...base, status: "awaitingApproval" };
    if (plot.coOwned) return { ...base, status: "coOwnedPending" };
    // A city with no rates offers no priority category, so it is not missing there.
    const missing = missingFields(plot).filter(
      (f) => settings.hasRates || f !== "priorityCategory",
    );
    if (missing.length > 0) return { ...base, status: "missingData", missing };
    if (!settings.hasRates) return { ...base, status: "noCityRates" };
    const area = plot.areaSqm!;
    const price = plot.pricePerSqm!;
    const category = plot.priorityCategory!;
    const rate = settings.rates.get(category);
    if (rate === undefined) return { ...base, status: "noRate", priorityCategory: category };
    const valueHalalas = plotValueHalalas(area, price);
    const ratePercent = rate;
    if (!meetsThreshold) return { ...base, status: "notDue", valueHalalas, ratePercent };
    const feeHalalas = plotFeeHalalas(area, price, rate);
    total += feeHalalas;
    return { ...base, status: "due", valueHalalas, ratePercent, feeHalalas };
  });

  return {
    ownerId,
    city: plots[0]?.city ?? "",
    cityHasRates: settings.hasRates,
    countedAreaSqm: formatArea(countedCents),
    plotsWithoutArea: counted.filter((p) => p.areaSqm === null).length,
    awaitingApproval: plots.length - approved.length,
    coOwnedPending: approved.length - counted.length,
    thresholdSqm: settings.thresholdSqm,
    meetsThreshold,
    totalFeeHalalas: total,
    plots: fees,
  };
}

/**
 * Fees for many owners' plots: one result per owner and city, cities in id
 * order, plots in the order given. Land in different cities is never added
 * together, and each city uses its own settings (item 13).
 */
export function whiteLandByOwnerCity(
  plots: LandPlot[],
  settingsFor: (city: string) => WhiteLandSettings,
): (OwnerFees & { inputs: LandPlot[] })[] {
  const groups = new Map<string, LandPlot[]>();
  for (const p of plots) {
    const k = `${p.ownerId}\u0000${p.city}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return [...groups.values()]
    .sort((a, b) => a[0].city.localeCompare(b[0].city))
    .map((group) => ({
      ...ownerWhiteLandFees(group[0].ownerId, group, settingsFor(group[0].city)),
      inputs: group,
    }));
}
