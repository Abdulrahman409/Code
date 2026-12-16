import type { FeeParameterRow } from "./parameters";

/**
 * White land fee (Phase 7 step 2). Pure functions, no database, so the rules
 * can be checked by hand in tests/unit/white-land.test.ts.
 *
 * Rules agreed on 16 December 2026:
 * - The yearly fee for a plot is its value times the rate for its priority
 *   zone, at the rates in force on the day asked for (today on screen).
 * - Value is area times the reviewed price per m2.
 * - The fee applies only when the owner's land, added together, is over the
 *   area threshold. Plots in every zone count toward that total, including
 *   zones whose rate is 0.
 * - Only approved land plots are used. A plot waiting for approval has no fee
 *   and does not count toward the total.
 * - A plot missing its area, zone or price shows as missing data, never as 0.
 *
 * Rates and the threshold come from the fee settings table, never from code.
 * Amounts are whole halalas; the fee is rounded once, halves up.
 */

export type LandPlot = {
  assetId: string;
  code: string;
  ownerId: string;
  approved: boolean;
  /** Decimal strings as stored, numeric(14,2). */
  areaSqm: string | null;
  pricePerSqm: string | null;
  priorityCategory: number | null;
};

export type MissingField = "areaSqm" | "priorityCategory" | "pricePerSqm";

export type PlotFee =
  | { assetId: string; code: string; status: "awaitingApproval" }
  | { assetId: string; code: string; status: "missingData"; missing: MissingField[] }
  /** The zone has no rate in force on the day. */
  | { assetId: string; code: string; status: "noRate"; priorityCategory: number }
  /** The owner's total is at or under the threshold, or the threshold is not set. */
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
  /** Approved land with a known area, in m2, as a decimal string. */
  countedAreaSqm: string;
  /** Approved plots with no area: the total may be too low. */
  plotsWithoutArea: number;
  awaitingApproval: number;
  /** null when no threshold is in force on the day. */
  thresholdSqm: string | null;
  overThreshold: boolean;
  totalFeeHalalas: number;
  plots: PlotFee[];
};

const CENTS = BigInt(100);
/** Rates are stored with four decimals: 7.5 percent is 75000. */
const RATE_SCALE = BigInt(10_000);

/** "1234.5" to 123450 hundredths. Accepts the numeric(14,2) and (14,4) forms Prisma returns. */
function scaled(value: string, scale: bigint): bigint {
  const digits = scale.toString().length - 1;
  const negative = value.startsWith("-");
  const [whole, rawFraction = ""] = (negative ? value.slice(1) : value).split(".");
  // numeric(14,4) values such as "5000.0000" carry zeros past the scale.
  const fraction = rawFraction.length > digits ? rawFraction.replace(/0+$/, "") : rawFraction;
  if (!/^\d+$/.test(whole) || !/^\d*$/.test(fraction) || fraction.length > digits) {
    throw new Error("Not a decimal with at most " + digits + " places");
  }
  const n = BigInt(whole) * scale + BigInt(fraction.padEnd(digits, "0") || "0");
  return negative ? -n : n;
}

/** a / b rounded to the nearest whole number, halves up. Both positive. */
function divideRounded(a: bigint, b: bigint): bigint {
  return (a * BigInt(2) + b) / (BigInt(2) * b);
}

function toNumber(n: bigint): number {
  if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount too large");
  return Number(n);
}

/** The rate and threshold in force, from rows already filtered with inForce(). */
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
  return { rates, thresholdSqm };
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

/** Fees for one owner's land plots, in the order given. */
export function ownerWhiteLandFees(
  ownerId: string,
  plots: LandPlot[],
  settings: ReturnType<typeof whiteLandSettings>,
): OwnerFees {
  const approved = plots.filter((p) => p.approved);
  const countedCents = approved.reduce(
    (sum, p) => (p.areaSqm === null ? sum : sum + scaled(p.areaSqm, CENTS)),
    BigInt(0),
  );
  const overThreshold =
    settings.thresholdSqm !== null && countedCents > scaled(settings.thresholdSqm, CENTS);

  let total = 0;
  const fees: PlotFee[] = plots.map((plot) => {
    const base = { assetId: plot.assetId, code: plot.code };
    if (!plot.approved) return { ...base, status: "awaitingApproval" };
    const missing = missingFields(plot);
    if (missing.length > 0) return { ...base, status: "missingData", missing };
    const area = plot.areaSqm!;
    const price = plot.pricePerSqm!;
    const category = plot.priorityCategory!;
    const rate = settings.rates.get(category);
    if (rate === undefined) return { ...base, status: "noRate", priorityCategory: category };
    const valueHalalas = plotValueHalalas(area, price);
    const ratePercent = rate;
    if (!overThreshold) return { ...base, status: "notDue", valueHalalas, ratePercent };
    const feeHalalas = plotFeeHalalas(area, price, rate);
    total += feeHalalas;
    return { ...base, status: "due", valueHalalas, ratePercent, feeHalalas };
  });

  return {
    ownerId,
    countedAreaSqm: formatArea(countedCents),
    plotsWithoutArea: approved.filter((p) => p.areaSqm === null).length,
    awaitingApproval: plots.length - approved.length,
    thresholdSqm: settings.thresholdSqm,
    overThreshold,
    totalFeeHalalas: total,
    plots: fees,
  };
}
