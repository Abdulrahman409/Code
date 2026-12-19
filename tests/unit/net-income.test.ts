import { describe, expect, it } from "vitest";
import { netIncome, yieldPercent } from "@/lib/net-income/calc";

/**
 * Hand-checked example for the net income page (after-pilot item 2).
 * All amounts in halalas: SAR 1.00 = 100.
 *
 *   B-1 building: value 1,000,000.00, bought for 800,000.00
 *     rent 30,000.00 + 25,000.50 = 55,000.50, expenses 4,000.25 + 1,000.25 = 5,000.50
 *     net 50,000.00 -> 5.00% on value, 6.25% on cost
 *   L-1 land: no value, bought for 400,000.00
 *     no rent, expenses 2,000.00 -> net -2,000.00 -> no yield on value, -0.50% on cost
 *   W-1 warehouse: value 300,000.00, no purchase price
 *     rent 9,000.00, no expenses -> net 9,000.00 -> 3.00% on value, none on cost
 *
 *   Totals: rent 64,000.50, expenses 7,000.50, net 57,000.00
 *     on value: (50,000 + 9,000) / 1,300,000 = 4.538...% -> 4.54% (L-1 has no value)
 *     on cost: (50,000 - 2,000) / 1,200,000 = 4.00% (W-1 has no price)
 */
const asset = (assetId: string, valueHalalas: number | null, purchaseHalalas: number | null) => ({
  assetId,
  code: assetId,
  type: "BUILDING",
  ownerName: "o",
  valueHalalas,
  purchaseHalalas,
});

describe("net income and net yield", () => {
  const result = netIncome(
    [
      asset("B-1", 100_000_000, 80_000_000),
      asset("L-1", null, 40_000_000),
      asset("W-1", 30_000_000, null),
    ],
    [
      { assetId: "B-1", halalas: 3_000_000 },
      { assetId: "B-1", halalas: 2_500_050 },
      { assetId: "W-1", halalas: 900_000 },
    ],
    [
      { assetId: "B-1", halalas: 400_025 },
      { assetId: "B-1", halalas: 100_025 },
      { assetId: "L-1", halalas: 200_000 },
    ],
  );
  const row = (id: string) => result.rows.find((r) => r.assetId === id)!;

  it("works out each asset as in the example", () => {
    expect(row("B-1")).toMatchObject({
      collectedHalalas: 5_500_050,
      expensesHalalas: 500_050,
      netHalalas: 5_000_000,
      yieldOnValue: 5,
      yieldOnCost: 6.25,
    });
    expect(row("L-1")).toMatchObject({
      netHalalas: -200_000,
      yieldOnValue: null,
      yieldOnCost: -0.5,
    });
    expect(row("W-1")).toMatchObject({ netHalalas: 900_000, yieldOnValue: 3, yieldOnCost: null });
  });

  it("adds up the totals, with yields over the assets that have the value", () => {
    expect(result.totals).toEqual({
      collectedHalalas: 6_400_050,
      shortTermHalalas: 0,
      expensesHalalas: 700_050,
      netHalalas: 5_700_000,
      valueHalalas: 130_000_000,
      purchaseHalalas: 120_000_000,
      yieldOnValue: 4.54,
      yieldOnCost: 4,
      missingValue: 1,
      missingCost: 1,
    });
  });

  it("rounds to two decimals, half away from zero, and gives no yield without a value", () => {
    expect(yieldPercent(100, 300)).toBe(33.33);
    expect(yieldPercent(1, 20_000)).toBe(0.01);
    expect(yieldPercent(-1, 20_000)).toBe(-0.01);
    expect(yieldPercent(0, 5_000)).toBe(0);
    expect(yieldPercent(500, null)).toBeNull();
    expect(yieldPercent(500, 0)).toBeNull();
  });
});

describe("net income with short-term rentals (item 11)", () => {
  it("adds revenue after commission to the rent collected", () => {
    // A building with rent 10,000.00, short-term 2,665.00 after commission,
    // expenses 300.00: net 12,365.00, on a value of 1,000,000.00 = 1.24%.
    const r = netIncome(
      [asset("S-1", 100_000_000, null)],
      [{ assetId: "S-1", halalas: 1_000_000 }],
      [{ assetId: "S-1", halalas: 30_000 }],
      [{ assetId: "S-1", halalas: 266_500 }],
    );
    expect(r.rows[0]).toMatchObject({
      collectedHalalas: 1_000_000,
      shortTermHalalas: 266_500,
      expensesHalalas: 30_000,
      netHalalas: 1_236_500,
      yieldOnValue: 1.24,
    });
    expect(r.totals).toMatchObject({ shortTermHalalas: 266_500, netHalalas: 1_236_500 });
  });
});
