import { describe, expect, it } from "vitest";
import type { Thresholds } from "@/lib/compare/decline";
import { compareProperties, median, worseThanMedian, type Row } from "@/lib/compare/report";

const T: Thresholds = {
  COLLECTION_RATE_POINTS: 10,
  OCCUPANCY_POINTS: 10,
  ARREARS_RISE_PERCENT: 25,
  ARREARS_RISE_MIN_SAR: 1000,
  NET_INCOME_DROP_PERCENT: 10,
};

// A building: 10,000 SAR due, 10 units, 2,000 SAR arrears, 120,000 SAR net
// income over twelve months, worth 2,000,000 SAR.
const base: Row = {
  assetId: "a",
  assetType: "BUILDING",
  city: "riyadh",
  district: null,
  ownerId: "L",
  agentId: null,
  rentDue: 1_000_000,
  rentCollected: 1_000_000,
  unitCount: 10,
  letUnitCount: 8,
  arrearsUpTo90: 200_000,
  arrearsUpTo365: 0,
  arrearsOver365: 0,
  whiteLandFee: 0,
  vacantFee: 0,
  incomeInMonth: 1_000_000,
  expensesInMonth: 0,
  netIncome12: 12_000_000,
  marketValue: 200_000_000,
  purchasePrice: null,
  shares: null,
};
const row = (over: Partial<Row>): Row => ({ ...base, ...over });

describe("median", () => {
  it("takes the middle value, or the mean of the two middle ones", () => {
    expect(median([100, 50, 80])).toBe(80);
    expect(median([300, 100])).toBe(200);
    expect(median([null, 40, null])).toBe(40);
    expect(median([null])).toBeNull();
  });
});

describe("comparing with the type's median", () => {
  // Three buildings collecting 100%, 50% and 80%; two warehouses with
  // 1,000 and 3,000 SAR arrears.
  const latest = [
    row({ assetId: "b1" }),
    row({ assetId: "b2", rentCollected: 500_000 }),
    row({ assetId: "b3", rentCollected: 800_000, marketValue: null }),
    row({ assetId: "w1", assetType: "WAREHOUSE", arrearsUpTo90: 100_000 }),
    row({ assetId: "w2", assetType: "WAREHOUSE", arrearsUpTo90: 0, arrearsOver365: 300_000 }),
  ];
  const { groups, alerts } = compareProperties(latest, [[], [], []], T, null);

  it("groups by type and takes each figure's median within the type", () => {
    expect(groups.map((g) => g.type)).toEqual(["BUILDING", "WAREHOUSE"]);
    const [b, w] = groups;
    expect(b.median.collectionRate).toBe(80);
    expect(b.median.occupancy).toBe(80);
    // Yield 120,000 / 2,000,000 = 6% for b1 and b2; b3 has no value and is left out.
    expect(b.median.yieldOnValue).toBe(6);
    expect(w.median.arrears).toBe(200_000);
  });

  it("marks a figure worse than the median, arrears the other way round", () => {
    expect(worseThanMedian("collectionRate", 50, 80)).toBe(true);
    expect(worseThanMedian("collectionRate", 80, 80)).toBe(false);
    expect(worseThanMedian("arrears", 300_000, 200_000)).toBe(true);
    expect(worseThanMedian("arrears", 100_000, 200_000)).toBe(false);
    expect(worseThanMedian("yieldOnValue", null, 6)).toBe(false);
  });

  it("raises no alert without three months before", () => {
    expect(alerts).toEqual([]);
  });
});

describe("decline alerts", () => {
  const steady = [row({}), row({}), row({})].map((r) => [r]);

  it("needs the property in each of the three months before", () => {
    const latest = [row({ rentCollected: 0 })];
    expect(compareProperties(latest, [[row({})], [], [row({})]], T, null).alerts).toEqual([]);
    expect(compareProperties(latest, steady, T, null).alerts).toEqual([
      {
        figure: "collectionRate",
        latest: 0,
        average: 100,
        assetId: "a",
        assetType: "BUILDING",
        share: null,
      },
    ]);
  });

  it("decides on the whole property and shows a co-owner their share", () => {
    // Held 5 of 8 by L and 3 of 8 by V. Arrears 4,000 SAR against 2,000 before:
    // 100% and 2,000 SAR more, so an alert for both holders.
    const shares = {
      total: 8,
      holders: [
        { ownerId: "L", parts: 5 },
        { ownerId: "V", parts: 3 },
      ],
    };
    const latest = [row({ arrearsUpTo90: 400_000, shares })];
    const before = [row({ shares }), row({ shares }), row({ shares })].map((r) => [r]);

    const whole = compareProperties(latest, before, T, null);
    expect(whole.alerts).toEqual([
      {
        figure: "arrears",
        latest: 400_000,
        average: 200_000,
        assetId: "a",
        assetType: "BUILDING",
        share: null,
      },
    ]);

    // V sees 3/8: 4,000 x 3/8 = 1,500 SAR now, 2,000 x 3/8 = 750 SAR average.
    const v = compareProperties(latest, before, T, "V");
    expect(v.alerts).toEqual([
      {
        figure: "arrears",
        latest: 150_000,
        average: 75_000,
        assetId: "a",
        assetType: "BUILDING",
        share: { parts: 3, total: 8 },
      },
    ]);
    // Their net income is 120,000 x 3/8 = 45,000 SAR; the yield stays 6%.
    expect(v.groups[0].properties[0].figures.netIncome12).toBe(4_500_000);
    expect(v.groups[0].properties[0].figures.yieldOnValue).toBe(6);

    // An owner holding no share sees nothing.
    expect(compareProperties(latest, before, T, "X")).toEqual({ groups: [], alerts: [] });
  });

  it("a co-owner's small share still gets the alert the whole property raised", () => {
    // Whole arrears rise by 1,200 SAR (2,000 to 3,200: 60%). V's 1 of 8 rise is
    // only 150 SAR, below SAR 1,000, but the rule reads the whole property.
    const shares = {
      total: 8,
      holders: [
        { ownerId: "L", parts: 7 },
        { ownerId: "V", parts: 1 },
      ],
    };
    const latest = [row({ arrearsUpTo90: 320_000, shares })];
    const before = [row({ shares }), row({ shares }), row({ shares })].map((r) => [r]);
    const [alert] = compareProperties(latest, before, T, "V").alerts;
    expect(alert).toMatchObject({ figure: "arrears", latest: 40_000, average: 25_000 });
  });
});
