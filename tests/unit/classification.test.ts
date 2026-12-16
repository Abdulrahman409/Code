import { describe, expect, it } from "vitest";
import {
  classify,
  conditionFrom,
  ruleFormSchema,
  STARTING_RULES,
  valueAtRisk,
  type AssetFacts,
  type Rule,
} from "@/lib/classification/rules";

/** Phase 7 step 4: the starting rule set applied to typical assets. */

const rules: Rule[] = STARTING_RULES.map((r, i) => ({
  id: `r${i}`,
  priority: r.priority,
  name: r.name.en,
  condition: r.condition,
  status: r.status,
  proposedAction: r.proposedAction.en,
}));

const facts = (over: Partial<AssetFacts>): AssetFacts => ({
  assetId: "a1",
  type: "BUILDING",
  underDispute: false,
  oldestArrearsDays: 0,
  unitCount: 3,
  vacantUnitCount: 1,
  ...over,
});
const statusOf = (f: Partial<AssetFacts>, set = rules) => classify(facts(f), set)?.status ?? null;

describe("the starting rule set", () => {
  it("a partly let building with no old arrears is income-producing", () => {
    expect(statusOf({})).toBe("INCOME_PRODUCING");
  });

  it("dispute comes first, even with old arrears", () => {
    expect(statusOf({ underDispute: true, oldestArrearsDays: 400 })).toBe("DISPUTED");
  });

  it("arrears older than 90 days: 90 days is not enough, 91 is", () => {
    expect(statusOf({ oldestArrearsDays: 90 })).toBe("INCOME_PRODUCING");
    expect(statusOf({ oldestArrearsDays: 91 })).toBe("COLLECTION_DISTRESSED");
  });

  it("every unit vacant today makes a building or warehouse vacant", () => {
    expect(statusOf({ vacantUnitCount: 3 })).toBe("VACANT");
    expect(statusOf({ type: "WAREHOUSE", unitCount: 2, vacantUnitCount: 2 })).toBe("VACANT");
  });

  it("a building with no units is not vacant; it falls to the catch-all", () => {
    expect(statusOf({ unitCount: 0, vacantUnitCount: 0 })).toBe("INCOME_PRODUCING");
  });

  it("a land plot is undeveloped land unless disputed", () => {
    expect(statusOf({ type: "LAND", unitCount: 0, vacantUnitCount: 0 })).toBe("UNDEVELOPED_LAND");
    expect(statusOf({ type: "LAND", unitCount: 0, underDispute: true })).toBe("DISPUTED");
  });

  it("gives the matched rule's proposed action", () => {
    expect(classify(facts({ oldestArrearsDays: 200 }), rules)?.proposedAction).toBe(
      "Start collection and notify the tenant",
    );
  });
});

describe("order and gaps", () => {
  it("rules are tried by number, not by list position", () => {
    const reversed = [...rules].reverse();
    expect(statusOf({ underDispute: true }, reversed)).toBe("DISPUTED");
  });

  it("without the catch-all an asset can be left unclassified", () => {
    const noCatchAll = rules.filter((r) => r.condition.check !== "ANY");
    expect(statusOf({}, noCatchAll)).toBeNull();
  });
});

describe("value at risk", () => {
  it("adds unpaid rent and the estimated yearly fees", () => {
    expect(
      valueAtRisk({
        arrearsHalalas: 150_000,
        whiteLandFeeHalalas: 69_750_000,
        vacantFeeHalalas: 0,
      }),
    ).toBe(69_900_000);
  });
});

describe("rule form", () => {
  const base = {
    priority: "20",
    name: "Old arrears",
    status: "COLLECTION_DISTRESSED",
    proposedAction: "Collect",
    active: "on",
    effectiveFrom: "2026-01-01",
  };
  it("the arrears check needs its number of days; the type check needs a type", () => {
    const r = ruleFormSchema.safeParse({ ...base, check: "ARREARS_OLDER_THAN", days: "" });
    expect(r.success).toBe(false);
    const t = ruleFormSchema.safeParse({ ...base, check: "ASSET_TYPE", assetType: "" });
    expect(t.success).toBe(false);
  });
  it("stores only what the check uses", () => {
    const r = ruleFormSchema.parse({
      ...base,
      check: "ARREARS_OLDER_THAN",
      days: "60",
      assetType: "LAND",
    });
    expect(conditionFrom(r)).toEqual({ check: "ARREARS_OLDER_THAN", days: 60 });
    const any = ruleFormSchema.parse({ ...base, check: "ANY", days: "60", active: undefined });
    expect(conditionFrom(any)).toEqual({ check: "ANY" });
    expect(any.active).toBe(false);
  });
});
