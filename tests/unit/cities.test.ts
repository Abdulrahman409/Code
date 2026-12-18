import { describe, expect, it } from "vitest";
import { CITIES, CITY_IDS, DEFAULT_CITY, REGIONS, cityName, isCity } from "@/lib/cities/list";
import { inForceByCity, type FeeParameterRow } from "@/lib/fees/parameters";
import { buildingVacantFee, vacantSettings, type BuildingInput } from "@/lib/fees/vacant";
import { whiteLandByOwnerCity, whiteLandSettings, type LandPlot } from "@/lib/fees/white-land";

/**
 * After-pilot item 13 step 1: fee values per city. Values here are test
 * values; the real ones live in the fee settings table.
 */

const row = (
  city: string,
  key: FeeParameterRow["key"],
  value: string,
  priorityCategory: number | null = null,
  effectiveFrom = "2026-01-01",
): FeeParameterRow => ({
  id: `${city}-${key}-${priorityCategory}-${effectiveFrom}`,
  key,
  city,
  priorityCategory,
  value,
  isEstimate: false,
  effectiveFrom,
  note: null,
});

const params = [
  row("riyadh", "WHITE_LAND_RATE", "10.0000", 1),
  row("riyadh", "WHITE_LAND_THRESHOLD_SQM", "5000.0000"),
  row("riyadh", "VACANT_FEE_RATE", "2.5000"),
  row("riyadh", "LEGAL_VACANCY_MONTHS", "6.0000"),
  row("jeddah", "WHITE_LAND_RATE", "5.0000", 1),
  row("jeddah", "WHITE_LAND_THRESHOLD_SQM", "3000.0000"),
  // A Jeddah rate that starts after the day used below.
  row("jeddah", "WHITE_LAND_RATE", "7.5000", 1, "2027-01-01"),
];
const DAY = "2026-12-18";
const byCity = inForceByCity(params, DAY);
const landFor = (city: string) => whiteLandSettings(byCity.get(city) ?? []);

let n = 0;
const plot = (over: Partial<LandPlot>): LandPlot => ({
  assetId: `p${++n}`,
  code: `L-${n}`,
  ownerId: "o1",
  city: "riyadh",
  approved: true,
  areaSqm: "4000.00",
  pricePerSqm: "1000.00",
  priorityCategory: 1,
  ...over,
});

describe("city list", () => {
  it("has unique ids, every city in a known region, and the three pilot cities", () => {
    expect(new Set(CITY_IDS).size).toBe(CITY_IDS.length);
    const regions = new Set(REGIONS.map((r) => r.id));
    for (const c of CITIES) expect(regions.has(c.region)).toBe(true);
    for (const id of ["riyadh", "jeddah", "dammam"]) expect(isCity(id)).toBe(true);
    expect(DEFAULT_CITY).toBe("riyadh");
    expect(isCity("atlantis")).toBe(false);
    expect(cityName("jeddah", "ar")).toBe("جدة");
    expect(cityName("jeddah", "en")).toBe("Jeddah");
  });
});

describe("values in force, per city", () => {
  it("keeps each city's values apart and takes the latest started value", () => {
    expect([...byCity.keys()].sort()).toEqual(["jeddah", "riyadh"]);
    expect(landFor("jeddah").rates.get(1)).toBe("5.0000");
    expect(landFor("riyadh").rates.get(1)).toBe("10.0000");
    expect(whiteLandSettings(inForceByCity(params, "2027-01-01").get("jeddah")!).rates.get(1)).toBe(
      "7.5000",
    );
  });
});

describe("white land, per owner and city", () => {
  it("never adds land in two cities together for the threshold", () => {
    // 4,000 m2 in Riyadh and 4,000 m2 in Jeddah: 8,000 m2 in all, but
    // Riyadh's 4,000 is under its 5,000 threshold; Jeddah's is over its 3,000.
    const r = whiteLandByOwnerCity([plot({ city: "riyadh" }), plot({ city: "jeddah" })], landFor);
    expect(r.map((g) => [g.city, g.countedAreaSqm, g.meetsThreshold])).toEqual([
      ["jeddah", "4000.00", true],
      ["riyadh", "4000.00", false],
    ]);
    // Jeddah: 4,000 x 1,000 x 5% = SAR 200,000. Riyadh: nothing due.
    expect(r.map((g) => g.totalFeeHalalas)).toEqual([20_000_000, 0]);
    expect(r[1].plots[0].status).toBe("notDue");
  });

  it("keeps two owners in one city apart", () => {
    const r = whiteLandByOwnerCity(
      [plot({ ownerId: "o1", areaSqm: "3000.00" }), plot({ ownerId: "o2", areaSqm: "3000.00" })],
      landFor,
    );
    expect(r.map((g) => [g.ownerId, g.meetsThreshold])).toEqual([
      ["o1", false],
      ["o2", false],
    ]);
  });

  it("marks plots in a city with no rates and leaves them out of the total", () => {
    const [g] = whiteLandByOwnerCity(
      [plot({ city: "dammam", areaSqm: "9000.00" }), plot({ city: "dammam", approved: false })],
      landFor,
    );
    expect(g.cityHasRates).toBe(false);
    expect(g.totalFeeHalalas).toBe(0);
    // Approval and missing data still come first, as in every other city.
    expect(g.plots.map((p) => p.status)).toEqual(["noCityRates", "awaitingApproval"]);
  });

  it("still reports missing data before the missing city rates", () => {
    const [g] = whiteLandByOwnerCity([plot({ city: "dammam", pricePerSqm: null })], landFor);
    expect(g.plots[0].status).toBe("missingData");
  });
});

describe("vacant fee, per city", () => {
  const vacant = { occupancy: "VACANT" as const, vacancyStartDate: "2026-01-01", fromLeases: true };
  const building = (city: string): BuildingInput => ({
    assetId: "b1",
    code: "B-1",
    ownerId: "o1",
    city,
    approved: true,
    marketValue: "1000000.00",
    units: [{ code: "U-1", occupancy: vacant }],
  });
  const vacantFor = (city: string) => vacantSettings(byCity.get(city) ?? []);

  it("uses the city's own rate and period", () => {
    const fee = buildingVacantFee(building("riyadh"), vacantFor("riyadh"), DAY);
    // SAR 1,000,000 x 2.5% = SAR 25,000
    expect(fee).toMatchObject({ status: "due", feeHalalas: 2_500_000 });
  });

  it("shows no rates yet in a city with neither value, and nothing is due", () => {
    expect(buildingVacantFee(building("jeddah"), vacantFor("jeddah"), DAY).status).toBe(
      "noCityRates",
    );
  });

  it("shows settings incomplete when the city has only one of the two values", () => {
    const half = vacantSettings([row("khobar", "VACANT_FEE_RATE", "2.5000")]);
    expect(buildingVacantFee(building("khobar"), half, DAY).status).toBe("noSettings");
  });
});
