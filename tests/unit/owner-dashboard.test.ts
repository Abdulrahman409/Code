import { describe, expect, it } from "vitest";
import {
  assetValueHalalas,
  summarize,
  TOP_ACTIONS,
  type DashboardAsset,
} from "@/lib/dashboard/owner";

/** Owner dashboard rules (FR-17), with numbers worked by hand. */

function asset(code: string, over: Partial<DashboardAsset> = {}): DashboardAsset {
  return {
    assetId: code,
    code,
    name: null,
    district: null,
    type: "BUILDING",
    ownerName: "Owner",
    share: null,
    status: "INCOME_PRODUCING",
    proposedAction: "Keep",
    arrearsHalalas: 0,
    arrearsAgeing: { upTo90: 0, upTo365: 0, over365: 0 },
    whiteLandFeeHalalas: 0,
    vacantFeeHalalas: 0,
    valueAtRiskHalalas: 0,
    unitCount: 0,
    vacantUnitCount: 0,
    valueHalalas: null,
    ...over,
  };
}

describe("asset value", () => {
  it("land is area times price per m2", () => {
    // 6,200 m2 x SAR 1,500 = SAR 9,300,000
    expect(assetValueHalalas({ type: "LAND", areaSqm: "6200.00", pricePerSqm: "1500.00" })).toBe(
      930_000_000,
    );
    // 333.33 m2 x SAR 1,234.57 = SAR 411,519.21 (411,519.2181 rounded)
    expect(assetValueHalalas({ type: "LAND", areaSqm: "333.33", pricePerSqm: "1234.57" })).toBe(
      41_151_922,
    );
  });

  it("buildings and warehouses use their market value", () => {
    expect(assetValueHalalas({ type: "BUILDING", marketValue: "14500000.00" })).toBe(1_450_000_000);
    expect(assetValueHalalas({ type: "WAREHOUSE", marketValue: "6000000.5" })).toBe(600_000_050);
  });

  it("a missing value is missing, never zero", () => {
    expect(assetValueHalalas({ type: "LAND", areaSqm: null, pricePerSqm: "1500" })).toBeNull();
    expect(assetValueHalalas({ type: "LAND", areaSqm: "100", pricePerSqm: null })).toBeNull();
    expect(assetValueHalalas({ type: "WAREHOUSE", marketValue: null })).toBeNull();
  });
});

describe("summary", () => {
  it("adds up counts, value, units and money", () => {
    const s = summarize([
      asset("L1", {
        type: "LAND",
        whiteLandFeeHalalas: 69_750_000,
        valueAtRiskHalalas: 69_750_000,
        valueHalalas: 930_000_000,
      }),
      asset("B1", {
        arrearsHalalas: 3_000_000,
        arrearsAgeing: { upTo90: 1_000_000, upTo365: 0, over365: 2_000_000 },
        vacantFeeHalalas: 500_000,
        valueAtRiskHalalas: 3_500_000,
        unitCount: 4,
        vacantUnitCount: 1,
        valueHalalas: 1_450_000_000,
      }),
      asset("W1", { type: "WAREHOUSE", unitCount: 2, vacantUnitCount: 2 }),
    ]);
    expect(s.assetCount).toBe(3);
    expect(s.byType).toEqual({ LAND: 1, WAREHOUSE: 1, BUILDING: 1, REST_HOUSE: 0 });
    expect(s.valueHalalas).toBe(2_380_000_000);
    expect(s.missingValue).toBe(1);
    expect(s.units).toBe(6);
    expect(s.letUnits).toBe(3);
    expect(s.arrearsHalalas).toBe(3_000_000);
    expect(s.whiteLandFeeHalalas).toBe(69_750_000);
    expect(s.vacantFeeHalalas).toBe(500_000);
    // The two fee estimates together, shown apart from the arrears.
    expect(s.feesHalalas).toBe(70_250_000);
    expect(s.atRiskHalalas).toBe(73_250_000);
    // Largest first; the two zero bands keep their fixed order at the end.
    expect(s.causes).toEqual([
      { cause: "whiteLand", halalas: 69_750_000 },
      { cause: "rentOver365", halalas: 2_000_000 },
      { cause: "rentUpTo90", halalas: 1_000_000 },
      { cause: "vacant", halalas: 500_000 },
      { cause: "rentUpTo365", halalas: 0 },
    ]);
  });

  it("top actions keep the ranking, leave out nothing-at-risk, and stop at ten", () => {
    const ranked = Array.from({ length: 12 }, (_, i) =>
      asset(`A${String(i).padStart(2, "0")}`, { valueAtRiskHalalas: 1200 - i * 100 }),
    );
    ranked.push(asset("Z0"));
    const s = summarize(ranked);
    expect(s.topActions).toHaveLength(TOP_ACTIONS);
    expect(s.topActions.map((a) => a.code)).toEqual(ranked.slice(0, 10).map((a) => a.code));

    const few = summarize([asset("A", { valueAtRiskHalalas: 5 }), asset("B")]);
    expect(few.topActions.map((a) => a.code)).toEqual(["A"]);
  });

  it("an empty portfolio is all zeros", () => {
    const s = summarize([]);
    expect(s.assetCount).toBe(0);
    expect(s.atRiskHalalas).toBe(0);
    expect(s.topActions).toEqual([]);
  });
});
