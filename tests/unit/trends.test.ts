import { describe, expect, it } from "vitest";
import { readFilters, filterQuery, parseMonth } from "@/lib/snapshots/queries";
import { changedProperties, sumMonth, type MonthRow } from "@/lib/snapshots/trends";

/** A frozen row with everything zero, so each test names only what it uses. */
function row(assetId: string, over: Partial<MonthRow> = {}): MonthRow {
  return {
    assetId,
    rentDue: 0,
    rentCollected: 0,
    unitCount: 0,
    letUnitCount: 0,
    arrearsUpTo90: 0,
    arrearsUpTo365: 0,
    arrearsOver365: 0,
    whiteLandFee: 0,
    vacantFee: 0,
    incomeInMonth: 0,
    expensesInMonth: 0,
    netIncome12: 0,
    marketValue: null,
    purchasePrice: null,
    ...over,
  };
}

describe("sumMonth", () => {
  it("adds two properties and works out the rates by hand", () => {
    // Building: 3 units, 2 let, SAR 15,000 due, 10,000 collected.
    // Warehouse: 1 unit, let, SAR 5,000 due, 5,000 collected.
    // Rate 15,000 / 20,000 = 75%. Occupancy 3 / 4 = 75%.
    const t = sumMonth([
      row("b", { unitCount: 3, letUnitCount: 2, rentDue: 1_500_000, rentCollected: 1_000_000 }),
      row("w", { unitCount: 1, letUnitCount: 1, rentDue: 500_000, rentCollected: 500_000 }),
    ]);
    expect(t.properties).toBe(2);
    expect(t.rentDue).toBe(2_000_000);
    expect(t.rentCollected).toBe(1_500_000);
    expect(t.collectionRate).toBe(75);
    expect(t.occupancy).toBe(75);
  });

  it("value at risk is arrears of every age plus both fees", () => {
    // 1,000 + 2,000 + 3,000 arrears, white land fee 4,000, vacant fee 500: 10,500.
    const t = sumMonth([
      row("a", {
        arrearsUpTo90: 100_000,
        arrearsUpTo365: 200_000,
        arrearsOver365: 300_000,
      }),
      row("l", { whiteLandFee: 400_000, vacantFee: 50_000 }),
    ]);
    expect(t.arrears).toBe(600_000);
    expect(t.valueAtRisk).toBe(1_050_000);
  });

  it("net in the month is income less expenses and may be negative", () => {
    const t = sumMonth([row("a", { incomeInMonth: 200_000, expensesInMonth: 350_000 })]);
    expect(t.netInMonth).toBe(-150_000);
  });

  it("yield counts only properties with a market value", () => {
    // Valued: net 30,000 on 1,000,000 = 3%. The unvalued property's 50,000 is left out.
    const t = sumMonth([
      row("v", { netIncome12: 3_000_000, marketValue: 100_000_000 }),
      row("n", { netIncome12: 5_000_000, marketValue: null }),
    ]);
    expect(t.netIncome12Valued).toBe(3_000_000);
    expect(t.marketValue).toBe(100_000_000);
    expect(t.yieldOnValue).toBe(3);
  });

  it("rates are empty, not zero, when there is nothing to divide by", () => {
    const t = sumMonth([row("l")]);
    expect(t.collectionRate).toBeNull();
    expect(t.occupancy).toBeNull();
    expect(t.yieldOnValue).toBeNull();
    expect(sumMonth([]).properties).toBe(0);
  });
});

describe("changedProperties", () => {
  it("flags a property whose collected rent was corrected after freezing", () => {
    const frozen = [row("a", { rentCollected: 100 }), row("b", { rentDue: 50 })];
    const now = [row("a", { rentCollected: 200 }), row("b", { rentDue: 50 })];
    expect([...changedProperties(frozen, now)]).toEqual(["a"]);
  });

  it("ignores market value and purchase price, which are today's estimates", () => {
    const frozen = [row("a", { marketValue: 100, purchasePrice: 80 })];
    const now = [row("a", { marketValue: 900, purchasePrice: 10 })];
    expect(changedProperties(frozen, now).size).toBe(0);
  });

  it("leaves out properties that today's records no longer include", () => {
    expect(changedProperties([row("gone", { rentDue: 1 })], []).size).toBe(0);
  });
});

describe("address filters and months", () => {
  it("reads the five filters and drops an unknown type or city", () => {
    expect(
      readFilters({
        city: "jeddah",
        district: " الملقا ",
        owner: "o1",
        type: "CASTLE",
        agent: ["g1", "g2"],
      }),
    ).toEqual({ city: "jeddah", district: "الملقا", ownerId: "o1", type: null, agentId: "g1" });
    expect(readFilters({ type: "LAND" }).type).toBe("LAND");
    expect(readFilters({ city: "atlantis" }).city).toBeNull();
  });

  it("writes the filters back as a query", () => {
    expect(
      filterQuery({ city: null, district: null, ownerId: null, type: null, agentId: null }),
    ).toBe("");
    expect(
      filterQuery({ city: "dammam", district: null, ownerId: "o1", type: "LAND", agentId: null }),
    ).toBe("?city=dammam&owner=o1&type=LAND");
  });

  it("accepts a month as yyyy-mm only", () => {
    expect(parseMonth("2026-11")).toBe("2026-11-01");
    expect(parseMonth("2026-13")).toBeNull();
    expect(parseMonth("2026-11-01")).toBeNull();
    expect(parseMonth("x")).toBeNull();
  });
});
