import { describe, expect, it } from "vitest";
import {
  createAssetSchema,
  splitAsset,
  unitSchema,
  updateAssetSchema,
} from "@/lib/register/schemas";

const base = { code: "R-1", ownerId: "o1", city: "riyadh" };

describe("asset input by type", () => {
  it("land keeps land fields and drops building fields", () => {
    const r = createAssetSchema.parse({
      ...base,
      type: "LAND",
      insideUrbanBoundary: "yes",
      priorityCategory: "2",
      estimatedValue: "1500000.50",
      floors: "4",
    });
    expect(r.type).toBe("LAND");
    const { details } = splitAsset(r);
    expect(details).toMatchObject({
      insideUrbanBoundary: true,
      priorityCategory: 2,
      estimatedValue: "1500000.50",
    });
    expect(details).not.toHaveProperty("floors");
  });

  it("building keeps its main systems", () => {
    const r = createAssetSchema.parse({
      ...base,
      type: "BUILDING",
      floors: "3",
      hvacSystem: "central",
    });
    expect(splitAsset(r).details).toMatchObject({ floors: 3, hvacSystem: "central", lifts: null });
  });

  it("empty text becomes null", () => {
    const r = createAssetSchema.parse({ ...base, type: "WAREHOUSE", district: "  ", services: "" });
    expect(r.district).toBeNull();
    expect(splitAsset(r).details).toMatchObject({ services: null, numberOfUnits: null });
  });

  it("money is a decimal string with at most two decimals, never a float", () => {
    expect(
      createAssetSchema.safeParse({ ...base, type: "LAND", estimatedValue: "10.123" }).success,
    ).toBe(false);
    expect(
      createAssetSchema.safeParse({ ...base, type: "LAND", estimatedValue: "-5" }).success,
    ).toBe(false);
    const r = createAssetSchema.parse({ ...base, type: "LAND", estimatedValue: "0.10" });
    expect(splitAsset(r).details.estimatedValue).toBe("0.10");
  });

  it("requires code, owner and a known type", () => {
    const r = createAssetSchema.safeParse({ type: "SHIP" });
    expect(r.success).toBe(false);
    expect(createAssetSchema.safeParse({ type: "LAND", ownerId: "o1" }).success).toBe(false);
  });

  it("coordinates must come as a pair and stay in range", () => {
    expect(createAssetSchema.safeParse({ ...base, type: "LAND", latitude: "24.7" }).success).toBe(
      false,
    );
    expect(
      createAssetSchema.safeParse({ ...base, type: "LAND", latitude: "95", longitude: "46.6" })
        .success,
    ).toBe(false);
    expect(
      createAssetSchema.safeParse({
        ...base,
        type: "LAND",
        latitude: "24.713552",
        longitude: "46.675297",
      }).success,
    ).toBe(true);
  });

  it("an edit carries the asset id and no owner", () => {
    const r = updateAssetSchema.parse({
      assetId: "a1",
      type: "LAND",
      code: "X",
      city: "jeddah",
    });
    expect(r).toMatchObject({ assetId: "a1" });
    expect(r).not.toHaveProperty("ownerId");
  });
});

describe("city (item 13)", () => {
  it("is required and must be on the list", () => {
    const noCity = { code: "R-1", ownerId: "o1" };
    const missing = createAssetSchema.safeParse({ ...noCity, type: "LAND" });
    expect(missing.error?.issues.map((i) => [i.path[0], i.message])).toEqual([
      ["city", "err.city"],
    ]);
    expect(createAssetSchema.safeParse({ ...base, type: "LAND", city: "atlantis" }).success).toBe(
      false,
    );
    expect(createAssetSchema.parse({ ...base, type: "LAND", city: "dammam" }).city).toBe("dammam");
  });
});

describe("unit input", () => {
  it("accepts a vacant unit with its vacancy start date", () => {
    const r = unitSchema.parse({
      assetId: "a1",
      code: "101",
      type: "APARTMENT",
      occupancy: "VACANT",
      vacancyStartDate: "2026-03-01",
      areaSqm: "120",
    });
    expect(r).toMatchObject({ unitId: null, vacancyStartDate: "2026-03-01", areaSqm: "120" });
  });

  it("rejects an unknown unit type or a bad date", () => {
    expect(
      unitSchema.safeParse({ assetId: "a", code: "1", type: "CASTLE", occupancy: "VACANT" })
        .success,
    ).toBe(false);
    expect(
      unitSchema.safeParse({
        assetId: "a",
        code: "1",
        type: "SHOP",
        occupancy: "VACANT",
        vacancyStartDate: "1/3/2026",
      }).success,
    ).toBe(false);
  });
});

describe("technical condition uses the fixed scale", async () => {
  const { technicalCondition } = await import("@/lib/register/schemas");
  it("accepts good, fair, poor and empty", () => {
    expect(technicalCondition.parse("GOOD")).toBe("GOOD");
    expect(technicalCondition.parse("FAIR")).toBe("FAIR");
    expect(technicalCondition.parse("POOR")).toBe("POOR");
    expect(technicalCondition.parse("")).toBeNull();
    expect(technicalCondition.parse(null)).toBeNull();
  });
  it("refuses anything else", () => {
    for (const v of ["good", "needs work", "جيدة", 1]) {
      expect(technicalCondition.safeParse(v).success, String(v)).toBe(false);
    }
  });
});

describe("owner type and agent relationship use fixed lists", async () => {
  const { ownerType, agentRelationship, ownerSchema } = await import("@/lib/register/schemas");
  it("accepts the listed values and empty", () => {
    for (const v of ["INDIVIDUAL", "COMPANY", "GOVERNMENT"]) expect(ownerType.parse(v)).toBe(v);
    for (const v of ["EMPLOYEE", "BROKER", "CONTRACTOR"])
      expect(agentRelationship.parse(v)).toBe(v);
    expect(ownerType.parse("")).toBeNull();
    expect(ownerSchema.parse({ name: "مالك", type: "" }).type).toBeNull();
  });
  it("refuses anything else", () => {
    for (const v of ["company", "وقف", "endowment"]) {
      expect(ownerType.safeParse(v).success, v).toBe(false);
      expect(agentRelationship.safeParse(v).success, v).toBe(false);
    }
  });
});
