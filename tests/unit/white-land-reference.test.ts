import { describe, expect, it } from "vitest";
import type { FeeParameterRow } from "@/lib/fees/parameters";
import { ownerWhiteLandFees, whiteLandSettings, type LandPlot } from "@/lib/fees/white-land";

/**
 * Phase 7 "done when", fee half (decided 16 December 2026): the ministry's
 * calculator needs a Nafath sign-in, so the reference is a hand calculation
 * from the published executive regulation (Umm al-Qura, 22 August 2025).
 * The three invented owners and every step are in docs/fee-check-white-land.md.
 * Rates are the regulation's: Article 6(2). Threshold: Article 7(4).
 */

const row = (key: FeeParameterRow["key"], value: string, priorityCategory: number | null = null) =>
  ({
    id: `${key}-${priorityCategory}`,
    key,
    city: "riyadh",
    priorityCategory,
    value,
    isEstimate: false,
    effectiveFrom: "2025-08-22",
    note: null,
  }) satisfies FeeParameterRow;

const settings = whiteLandSettings([
  row("WHITE_LAND_RATE", "10.0000", 1),
  row("WHITE_LAND_RATE", "7.5000", 2),
  row("WHITE_LAND_RATE", "5.0000", 3),
  row("WHITE_LAND_RATE", "2.5000", 4),
  row("WHITE_LAND_RATE", "0.0000", 5),
  row("WHITE_LAND_THRESHOLD_SQM", "5000.0000"),
]);

const plot = (
  code: string,
  ownerId: string,
  areaSqm: string,
  pricePerSqm: string,
  priorityCategory: number,
): LandPlot => ({
  assetId: code,
  code,
  ownerId,
  city: "riyadh",
  approved: true,
  areaSqm,
  pricePerSqm,
  priorityCategory,
});

describe("white land fee against the hand calculation", () => {
  it("owner 1: two plots over the threshold, one with an odd area and price", () => {
    const r = ownerWhiteLandFees(
      "o1",
      [
        plot("REF-1A", "o1", "6000.00", "1200.00", 1),
        plot("REF-1B", "o1", "2345.67", "1234.56", 4),
      ],
      settings,
    );
    expect(r.countedAreaSqm).toBe("8345.67");
    expect(r.meetsThreshold).toBe(true);
    expect(r.plots).toMatchObject([
      { code: "REF-1A", status: "due", feeHalalas: 72_000_000 }, // SAR 720,000.00
      { code: "REF-1B", status: "due", feeHalalas: 7_239_676 }, // SAR 72,396.76
    ]);
    expect(r.totalFeeHalalas).toBe(79_239_676); // SAR 792,396.76
  });

  it("owner 2: exactly 5,000 m2 with a zone 5 plot is charged", () => {
    const r = ownerWhiteLandFees(
      "o2",
      [plot("REF-2A", "o2", "3000.00", "900.00", 3), plot("REF-2B", "o2", "2000.00", "600.00", 5)],
      settings,
    );
    expect(r.countedAreaSqm).toBe("5000.00");
    expect(r.meetsThreshold).toBe(true);
    expect(r.plots).toMatchObject([
      { code: "REF-2A", status: "due", feeHalalas: 13_500_000 }, // SAR 135,000.00
      { code: "REF-2B", status: "due", feeHalalas: 0 },
    ]);
    expect(r.totalFeeHalalas).toBe(13_500_000);
  });

  it("owner 3: under the threshold, nothing is due", () => {
    const r = ownerWhiteLandFees("o3", [plot("REF-3A", "o3", "4800.00", "1500.00", 2)], settings);
    expect(r.meetsThreshold).toBe(false);
    expect(r.plots[0]).toMatchObject({ status: "notDue", valueHalalas: 720_000_000 });
    expect(r.totalFeeHalalas).toBe(0);
  });
});
