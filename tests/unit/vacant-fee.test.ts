import { describe, expect, it } from "vitest";
import type { Occupancy } from "@/lib/leases/arrears";
import {
  buildingVacantFee,
  vacantFeeHalalas,
  vacantSettings,
  type BuildingInput,
  type VacantSettings,
} from "@/lib/fees/vacant";

/**
 * Phase 7 step 3: the vacant property fee estimate, against numbers worked
 * by hand. The 2.5% rate and 6 months are test values; the real ones live in
 * the fee settings table.
 */

const settings: VacantSettings = {
  hasRates: true,
  ratePercent: "2.5000",
  rateIsEstimate: true,
  legalMonths: 6,
};

const vacant = (since: string | null): Occupancy => ({
  occupancy: "VACANT",
  vacancyStartDate: since,
  fromLeases: since !== null,
});
const let_: Occupancy = { occupancy: "OCCUPIED", vacancyStartDate: null, fromLeases: true };

const building = (over: Partial<BuildingInput>): BuildingInput => ({
  assetId: "b1",
  code: "B-1",
  ownerId: "o1",
  city: "riyadh",
  approved: true,
  marketValue: "14500000.00",
  units: [
    { code: "101", occupancy: vacant("2026-01-01") },
    { code: "102", occupancy: vacant("2026-01-01") },
  ],
  ...over,
});

describe("fee amount", () => {
  it("SAR 14,500,000 at 2.5% is SAR 362,500", () => {
    expect(vacantFeeHalalas("14500000.00", "2.5000")).toBe(36_250_000);
  });

  it("rounds once to the nearest halala, halves up", () => {
    // 1,234,567.89 x 2.5% = 30,864.19725 SAR
    expect(vacantFeeHalalas("1234567.89", "2.5000")).toBe(3_086_420);
    // 0.20 x 2.5% = 0.005 SAR = half a halala
    expect(vacantFeeHalalas("0.20", "2.5000")).toBe(1);
  });
});

describe("when a building is due", () => {
  it("vacant since 1 January with 6 months: not yet on 30 June, legally vacant on 1 July", () => {
    expect(buildingVacantFee(building({}), settings, "2026-06-30")).toMatchObject({
      status: "notYet",
      dueFrom: "2026-07-01",
    });
    expect(buildingVacantFee(building({}), settings, "2026-07-01")).toMatchObject({
      status: "due",
      valueHalalas: 1_450_000_000,
      feeHalalas: 36_250_000,
    });
  });

  it("the most recently vacated unit decides the date", () => {
    const b = building({
      units: [
        { code: "101", occupancy: vacant("2026-01-01") },
        { code: "102", occupancy: vacant("2026-03-15") },
      ],
    });
    expect(buildingVacantFee(b, settings, "2026-08-01")).toMatchObject({
      status: "notYet",
      dueFrom: "2026-09-15",
    });
  });

  it("a period ending in a short month ends on its last day", () => {
    const b = building({ units: [{ code: "101", occupancy: vacant("2026-08-31") }] });
    expect(buildingVacantFee(b, settings, "2027-02-27")).toMatchObject({
      status: "notYet",
      dueFrom: "2027-02-28",
    });
    expect(buildingVacantFee(b, settings, "2027-02-28").status).toBe("due");
  });

  it("one let unit means no fee for the whole building", () => {
    const b = building({
      units: [
        { code: "101", occupancy: vacant("2025-01-01") },
        { code: "102", occupancy: let_ },
      ],
    });
    expect(buildingVacantFee(b, settings, "2026-12-16")).toEqual({
      assetId: "b1",
      code: "B-1",
      status: "partlyLet",
      letUnits: 1,
      units: 2,
    });
  });
});

describe("what gets no fee", () => {
  it("a building waiting for review", () => {
    expect(buildingVacantFee(building({ approved: false }), settings, "2026-12-16").status).toBe(
      "awaitingApproval",
    );
  });

  it("missing data is listed, never treated as zero", () => {
    expect(buildingVacantFee(building({ units: [] }), settings, "2026-12-16")).toMatchObject({
      status: "missingData",
      missing: [{ field: "units" }],
    });
    const b = building({
      marketValue: null,
      units: [
        { code: "101", occupancy: vacant(null) },
        { code: "102", occupancy: vacant("2026-01-01") },
      ],
    });
    expect(buildingVacantFee(b, settings, "2026-12-16")).toMatchObject({
      status: "missingData",
      missing: [{ field: "marketValue" }, { field: "vacancyStartDate", unitCodes: ["101"] }],
    });
  });

  it("no rate or no legal period in the settings", () => {
    const none = vacantSettings([]);
    expect(none).toEqual({
      hasRates: false,
      ratePercent: null,
      rateIsEstimate: true,
      legalMonths: null,
    });
    expect(buildingVacantFee(building({}), none, "2026-12-16").status).toBe("noCityRates");
  });

  it("reads the rate and period from the settings rows", () => {
    const row = (key: "VACANT_FEE_RATE" | "LEGAL_VACANCY_MONTHS", value: string) => ({
      id: key,
      key,
      city: "riyadh",
      priorityCategory: null,
      value,
      isEstimate: key === "VACANT_FEE_RATE",
      effectiveFrom: "2026-01-01",
      note: null,
    });
    expect(
      vacantSettings([row("VACANT_FEE_RATE", "2.5000"), row("LEGAL_VACANCY_MONTHS", "6.0000")]),
    ).toEqual({ hasRates: true, ratePercent: "2.5000", rateIsEstimate: true, legalMonths: 6 });
  });
});
