import { describe, expect, it } from "vitest";
import type { FeeParameterRow } from "@/lib/fees/parameters";
import {
  ownerWhiteLandFees,
  plotFeeHalalas,
  plotValueHalalas,
  whiteLandSettings,
  type LandPlot,
} from "@/lib/fees/white-land";

/**
 * Phase 7 step 2: the white land fee, checked against numbers worked by hand.
 * Rates here are test values; the real ones live in the fee settings table.
 */

const row = (key: FeeParameterRow["key"], value: string, priorityCategory: number | null = null) =>
  ({
    id: `${key}-${priorityCategory}`,
    key,
    city: "riyadh",
    priorityCategory,
    value,
    isEstimate: false,
    effectiveFrom: "2026-01-01",
    note: null,
  }) satisfies FeeParameterRow;

const settings = whiteLandSettings([
  row("WHITE_LAND_RATE", "10.0000", 1),
  row("WHITE_LAND_RATE", "7.5000", 2),
  row("WHITE_LAND_RATE", "2.5000", 4),
  row("WHITE_LAND_RATE", "0.0000", 5),
  row("WHITE_LAND_THRESHOLD_SQM", "5000.0000"),
  row("LEGAL_VACANCY_MONTHS", "6.0000"),
]);

let n = 0;
const plot = (over: Partial<LandPlot>): LandPlot => ({
  assetId: `a${++n}`,
  code: `L-${n}`,
  ownerId: "o1",
  city: "riyadh",
  approved: true,
  areaSqm: "1000.00",
  pricePerSqm: "1000.00",
  priorityCategory: 1,
  ...over,
});

describe("one plot", () => {
  it("6,000 m2 at SAR 1,000 in zone 2 (7.5%): value SAR 6,000,000, fee SAR 450,000", () => {
    expect(plotValueHalalas("6000.00", "1000.00")).toBe(600_000_000);
    expect(plotFeeHalalas("6000.00", "1000.00", "7.5000")).toBe(45_000_000);
  });

  it("rounds once, at the end, to the nearest halala", () => {
    // 1,234.57 x 333.33 = 411,519.2181 SAR; x 2.5% = 10,287.9804525 SAR
    expect(plotValueHalalas("1234.57", "333.33")).toBe(41_151_922);
    expect(plotFeeHalalas("1234.57", "333.33", "2.5000")).toBe(1_028_798);
  });

  it("half a halala rounds up", () => {
    // 1 x 0.20 x 2.5% = 0.005 SAR = 0.5 halala
    expect(plotFeeHalalas("1.00", "0.20", "2.5000")).toBe(1);
    expect(plotFeeHalalas("1.00", "0.19", "2.5000")).toBe(0);
  });
});

describe("owner total and threshold", () => {
  it("exactly 5,000 m2 reaches the threshold (Article 7(4): not less than 5,000 m2)", () => {
    const r = ownerWhiteLandFees(
      "o1",
      [plot({ areaSqm: "4000.00" }), plot({ areaSqm: "1000.00", priorityCategory: 5 })],
      settings,
    );
    expect(r.countedAreaSqm).toBe("5000.00");
    expect(r.meetsThreshold).toBe(true);
    // 4,000 x 1,000 x 10% = SAR 400,000; zone 5 is 0%
    expect(r.totalFeeHalalas).toBe(40_000_000);
    expect(r.plots.map((p) => p.status)).toEqual(["due", "due"]);
  });

  it("one hundredth of a m2 under is not enough", () => {
    const r = ownerWhiteLandFees("o1", [plot({ areaSqm: "4999.99" })], settings);
    expect(r.meetsThreshold).toBe(false);
    expect(r.plots[0].status).toBe("notDue");
  });

  it("zone 5 land counts toward the total and pushes zone 1 over", () => {
    const r = ownerWhiteLandFees(
      "o1",
      [plot({ areaSqm: "4000.00" }), plot({ areaSqm: "1500.00", priorityCategory: 5 })],
      settings,
    );
    expect(r.countedAreaSqm).toBe("5500.00");
    expect(r.meetsThreshold).toBe(true);
    // 4,000 x 1,000 x 10% = SAR 400,000; zone 5 is 0%
    expect(r.plots[0]).toMatchObject({ status: "due", feeHalalas: 40_000_000 });
    expect(r.plots[1]).toMatchObject({ status: "due", feeHalalas: 0 });
    expect(r.totalFeeHalalas).toBe(40_000_000);
  });

  it("a plot awaiting approval has no fee and does not count toward the total", () => {
    const r = ownerWhiteLandFees(
      "o1",
      [plot({ areaSqm: "3000.00" }), plot({ areaSqm: "3000.00", approved: false })],
      settings,
    );
    expect(r.countedAreaSqm).toBe("3000.00");
    expect(r.awaitingApproval).toBe(1);
    expect(r.meetsThreshold).toBe(false);
    expect(r.plots.map((p) => p.status)).toEqual(["notDue", "awaitingApproval"]);
  });

  it("a co-owned plot shows the rule as pending: no fee, not counted, never 0", () => {
    // 3,000 + 2,500 m2 would pass 5,000 m2, but the co-owned 2,500 m2 is left out.
    const r = ownerWhiteLandFees(
      "o1",
      [plot({ areaSqm: "3000.00" }), plot({ areaSqm: "2500.00", coOwned: true })],
      settings,
    );
    expect(r.countedAreaSqm).toBe("3000.00");
    expect(r.coOwnedPending).toBe(1);
    expect(r.meetsThreshold).toBe(false);
    expect(r.totalFeeHalalas).toBe(0);
    expect(r.plots.map((p) => p.status)).toEqual(["notDue", "coOwnedPending"]);
    expect(r.plots[1]).not.toHaveProperty("feeHalalas");
  });

  it("a co-owned plot stays pending even when the owner's other land is over the threshold", () => {
    const r = ownerWhiteLandFees(
      "o1",
      [
        plot({ areaSqm: "5000.00" }),
        plot({ areaSqm: "4000.00", coOwned: true, pricePerSqm: null }),
        plot({ areaSqm: "100.00", coOwned: true, approved: false }),
      ],
      settings,
    );
    expect(r.meetsThreshold).toBe(true);
    expect(r.totalFeeHalalas).toBe(50_000_000);
    expect(r.plotsWithoutArea).toBe(0);
    expect(r.coOwnedPending).toBe(1);
    expect(r.awaitingApproval).toBe(1);
    expect(r.plots.map((p) => p.status)).toEqual(["due", "coOwnedPending", "awaitingApproval"]);
  });

  it("missing data shows as missing, not as zero; its area still counts when known", () => {
    const r = ownerWhiteLandFees(
      "o1",
      [
        plot({ areaSqm: "6000.00", pricePerSqm: null }),
        plot({ areaSqm: null, priorityCategory: null }),
        plot({ areaSqm: "100.00" }),
      ],
      settings,
    );
    expect(r.countedAreaSqm).toBe("6100.00");
    expect(r.plotsWithoutArea).toBe(1);
    expect(r.plots[0]).toEqual({
      assetId: expect.any(String),
      code: expect.any(String),
      status: "missingData",
      missing: ["pricePerSqm"],
    });
    expect(r.plots[1]).toMatchObject({
      status: "missingData",
      missing: ["areaSqm", "priorityCategory"],
    });
    // 100 x 1,000 x 10% = SAR 10,000
    expect(r.plots[2]).toMatchObject({ status: "due", feeHalalas: 1_000_000 });
    expect(r.totalFeeHalalas).toBe(1_000_000);
  });

  it("a zone with no rate in force is flagged, not charged", () => {
    const r = ownerWhiteLandFees(
      "o1",
      [plot({ areaSqm: "6000.00", priorityCategory: 3 })],
      settings,
    );
    expect(r.plots[0]).toMatchObject({ status: "noRate", priorityCategory: 3 });
    expect(r.totalFeeHalalas).toBe(0);
  });

  it("with no threshold set, nothing is due", () => {
    const noThreshold = whiteLandSettings([row("WHITE_LAND_RATE", "10.0000", 1)]);
    const r = ownerWhiteLandFees("o1", [plot({ areaSqm: "9000.00" })], noThreshold);
    expect(r.thresholdSqm).toBeNull();
    expect(r.meetsThreshold).toBe(false);
    expect(r.plots[0].status).toBe("notDue");
  });
});
