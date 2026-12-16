import { describe, expect, it } from "vitest";
import {
  collection,
  missingFields,
  scorecard,
  shown,
  type CardAsset,
} from "@/lib/dashboard/scorecards";

/** Agent scorecard rules (FR-16), with numbers worked by hand. */

const TODAY = "2026-12-16";

describe("collection this year", () => {
  it("counts instalments due from 1 January to today only", () => {
    const c = collection(
      [
        { dueDate: "2025-12-31", amountDue: 500_00, amountCollected: 0 }, // last year
        { dueDate: "2026-01-01", amountDue: 1_000_00, amountCollected: 1_000_00 },
        { dueDate: "2026-06-01", amountDue: 1_000_00, amountCollected: 250_00 },
        { dueDate: "2026-12-16", amountDue: 1_000_00, amountCollected: 0 }, // due today
        { dueDate: "2026-12-17", amountDue: 1_000_00, amountCollected: 0 }, // not yet due
      ],
      TODAY,
    );
    // Due 3,000; collected 1,000 + 250 = 1,250; unpaid 1,750; 41.666...%
    expect(c.dueHalalas).toBe(300_000);
    expect(c.collectedHalalas).toBe(125_000);
    expect(c.unpaidHalalas).toBe(175_000);
    expect(c.ratePercent).toBeCloseTo(41.6667, 3);
  });

  it("an overpaid instalment does not cover another one", () => {
    const c = collection(
      [
        { dueDate: "2026-02-01", amountDue: 1_000_00, amountCollected: 1_500_00 },
        { dueDate: "2026-03-01", amountDue: 1_000_00, amountCollected: 0 },
      ],
      TODAY,
    );
    expect(c.collectedHalalas).toBe(100_000);
    expect(c.ratePercent).toBe(50);
  });

  it("nothing due gives no rate, not 0% or 100%", () => {
    expect(collection([], TODAY).ratePercent).toBeNull();
  });
});

describe("missing data", () => {
  it("land needs area, priority category and price per m2", () => {
    expect(
      missingFields({ type: "LAND", areaSqm: "6200", priorityCategory: 2, pricePerSqm: "1500" }),
    ).toEqual([]);
    expect(
      missingFields({ type: "LAND", areaSqm: null, priorityCategory: null, pricePerSqm: null }),
    ).toEqual(["areaSqm", "priorityCategory", "pricePerSqm"]);
  });

  it("buildings and warehouses need a value, units and vacancy dates", () => {
    expect(
      missingFields({
        type: "BUILDING",
        marketValue: "1000",
        units: [
          { code: "1", vacant: false, vacancyStartDate: null },
          { code: "2", vacant: true, vacancyStartDate: "2026-01-01" },
        ],
      }),
    ).toEqual([]);
    expect(missingFields({ type: "WAREHOUSE", marketValue: null, units: [] })).toEqual([
      "marketValue",
      "units",
    ]);
    expect(
      missingFields({
        type: "BUILDING",
        marketValue: "1000",
        units: [{ code: "1", vacant: true, vacancyStartDate: null }],
      }),
    ).toEqual(["vacancyStartDate"]);
  });
});

describe("one card", () => {
  const asset = (code: string, over: Partial<CardAsset> = {}): CardAsset => ({
    code,
    instalments: [],
    unitCount: 0,
    vacantUnitCount: 0,
    missing: [],
    ...over,
  });

  it("adds up the agent's assets", () => {
    const card = scorecard(
      [
        asset("L1", { missing: ["pricePerSqm"] }),
        asset("B1", {
          unitCount: 8,
          vacantUnitCount: 2,
          instalments: [{ dueDate: "2026-05-01", amountDue: 4_000_00, amountCollected: 3_000_00 }],
        }),
        asset("W1", { unitCount: 2, vacantUnitCount: 1 }),
      ],
      TODAY,
    );
    expect(card.assetCount).toBe(3);
    expect(card.collection.ratePercent).toBe(75);
    expect(card.collection.unpaidHalalas).toBe(100_000);
    // 3 of 10 units vacant
    expect(card.units).toBe(10);
    expect(card.vacantUnits).toBe(3);
    expect(card.vacancyPercent).toBe(30);
    // 2 of 3 assets complete
    expect(card.completeAssets).toBe(2);
    expect(card.completenessPercent).toBeCloseTo(66.667, 2);
    expect(card.incomplete).toEqual([{ code: "L1", missing: ["pricePerSqm"] }]);
  });

  it("an agent with no approved assets has no figures", () => {
    const card = scorecard([], TODAY);
    expect(card.collection.ratePercent).toBeNull();
    expect(card.vacancyPercent).toBeNull();
    expect(card.completenessPercent).toBeNull();
  });
});

describe("percent shown on the card", () => {
  it("rounds to whole numbers, with 0% and 100% only when exact", () => {
    expect(shown(100 / 3)).toBe(33);
    expect(shown(200 / 3)).toBe(67);
    expect(shown(0.4)).toBe(1);
    expect(shown(99.6)).toBe(99);
    expect(shown(0)).toBe(0);
    expect(shown(100)).toBe(100);
    expect(shown(null)).toBeNull();
  });
});
