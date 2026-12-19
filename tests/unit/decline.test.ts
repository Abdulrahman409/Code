import { describe, expect, it } from "vitest";
import { declines, type PropertyMonth, type Thresholds } from "@/lib/compare/decline";
import {
  thresholdNumbers,
  thresholdStanding,
  thresholdsInForce,
  type DeclineThresholdRow,
} from "@/lib/compare/thresholds";

// The starting values agreed on 19 December 2026.
const T: Thresholds = {
  COLLECTION_RATE_POINTS: 10,
  OCCUPANCY_POINTS: 10,
  ARREARS_RISE_PERCENT: 25,
  ARREARS_RISE_MIN_SAR: 1000,
  NET_INCOME_DROP_PERCENT: 10,
};

// A steady month: 10,000 SAR due and all collected, 8 of 10 units let,
// 2,000 SAR arrears, 120,000 SAR net income over twelve months.
const steady: PropertyMonth = {
  rentDue: 1_000_000,
  rentCollected: 1_000_000,
  unitCount: 10,
  letUnitCount: 8,
  arrears: 200_000,
  netIncome12: 12_000_000,
};
const m = (over: Partial<PropertyMonth>): PropertyMonth => ({ ...steady, ...over });
const figures = (latest: PropertyMonth, before = [steady, steady, steady], t = T) =>
  declines(latest, before, t).map((d) => d.figure);

describe("decline rule", () => {
  it("a steady property raises nothing", () => {
    expect(figures(steady)).toEqual([]);
  });

  it("needs three months before the latest", () => {
    expect(figures(m({ rentCollected: 0 }), [steady, steady])).toEqual([]);
  });

  it("collection rate: exactly 10 points below raises, 9.99 does not", () => {
    // Average 100%. 9,000 of 10,000 collected is 90%: a 10 point drop.
    expect(figures(m({ rentCollected: 900_000 }))).toEqual(["collectionRate"]);
    // 9,001 of 10,000 is 90.01%: 9.99 points.
    expect(figures(m({ rentCollected: 900_100 }))).toEqual([]);
  });

  it("collection rate averages only months with rent due", () => {
    // Before: 100%, nothing due, 80%. Average of the two with a rate: 90%.
    const before = [steady, m({ rentDue: 0, rentCollected: 0 }), m({ rentCollected: 800_000 })];
    // Latest 80%: 10 points below 90.
    const d = declines(m({ rentCollected: 800_000 }), before, T);
    expect(d).toEqual([{ figure: "collectionRate", latest: 80, average: 90 }]);
    // Latest with nothing due has no rate: no alert.
    expect(figures(m({ rentDue: 0, rentCollected: 0 }), before)).toEqual([]);
  });

  it("occupancy: 8 let of 10 before, 7 now is 10 points", () => {
    expect(figures(m({ letUnitCount: 7 }))).toEqual(["occupancy"]);
  });

  it("arrears need both 25% more and SAR 1,000 more", () => {
    // Average 2,000 SAR. 3,000 is 50% and 1,000 SAR more: alert.
    expect(figures(m({ arrears: 300_000 }))).toEqual(["arrears"]);
    // 2,999.99 is 999.99 SAR more: no alert.
    expect(figures(m({ arrears: 299_999 }))).toEqual([]);
    // Average 10,000 SAR, latest 12,000: 2,000 SAR more but only 20%: no alert.
    const big = m({ arrears: 1_000_000 });
    expect(figures(m({ arrears: 1_200_000 }), [big, big, big])).toEqual([]);
    // Latest 12,500: exactly 25% and 2,500 SAR more: alert.
    expect(figures(m({ arrears: 1_250_000 }), [big, big, big])).toEqual(["arrears"]);
  });

  it("arrears from nothing: SAR 1,000 is enough", () => {
    const none = m({ arrears: 0 });
    expect(figures(m({ arrears: 100_000 }), [none, none, none])).toEqual(["arrears"]);
    expect(figures(m({ arrears: 99_999 }), [none, none, none])).toEqual([]);
  });

  it("arrears average uses the three months: 1,000, 2,000 and 3,000 SAR", () => {
    const before = [m({ arrears: 100_000 }), m({ arrears: 200_000 }), m({ arrears: 300_000 })];
    // Average 2,000 SAR. 3,000 SAR now: alert, average reported as 200,000 halalas.
    expect(declines(m({ arrears: 300_000 }), before, T)).toEqual([
      { figure: "arrears", latest: 300_000, average: 200_000 },
    ]);
  });

  it("net income: exactly 10% below raises, only above a zero average", () => {
    // Average 120,000 SAR. 108,000 is 10% below.
    expect(figures(m({ netIncome12: 10_800_000 }))).toEqual(["netIncome12"]);
    expect(figures(m({ netIncome12: 10_800_001 }))).toEqual([]);
    const loss = m({ netIncome12: -100 });
    expect(figures(m({ netIncome12: -1_000_000 }), [loss, loss, loss])).toEqual([]);
  });

  it("a threshold with no value raises nothing for its figure", () => {
    const { COLLECTION_RATE_POINTS: _, ...rest } = T;
    expect(figures(m({ rentCollected: 0 }), undefined, rest)).toEqual([]);
    const { ARREARS_RISE_MIN_SAR: __, ...noMin } = T;
    expect(figures(m({ arrears: 900_000 }), undefined, noMin)).toEqual([]);
  });

  it("several figures can fall together, in a fixed order", () => {
    const bad = m({ rentCollected: 0, letUnitCount: 0, arrears: 900_000, netIncome12: 0 });
    expect(figures(bad)).toEqual(["collectionRate", "occupancy", "arrears", "netIncome12"]);
  });
});

describe("decline thresholds in force", () => {
  const row = (id: string, key: DeclineThresholdRow["key"], value: string, from: string) => ({
    id,
    key,
    value,
    effectiveFrom: from,
    note: null,
  });
  const rows = [
    row("a", "COLLECTION_RATE_POINTS", "10", "2026-01-01"),
    row("b", "COLLECTION_RATE_POINTS", "15", "2026-07-01"),
    row("c", "COLLECTION_RATE_POINTS", "5", "2027-01-01"),
    row("d", "ARREARS_RISE_MIN_SAR", "1000", "2026-01-01"),
  ];

  it("takes the latest value dated on or before the day", () => {
    expect(thresholdNumbers(thresholdsInForce(rows, "2026-12-19"))).toEqual({
      COLLECTION_RATE_POINTS: 15,
      ARREARS_RISE_MIN_SAR: 1000,
    });
    expect(thresholdNumbers(thresholdsInForce(rows, "2026-06-30")).COLLECTION_RATE_POINTS).toBe(10);
  });

  it("marks each value in force, upcoming or replaced", () => {
    const st = thresholdStanding(rows, "2026-12-19");
    expect(rows.map(st)).toEqual(["replaced", "inForce", "upcoming", "inForce"]);
  });
});
