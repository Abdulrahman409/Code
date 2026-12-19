import { describe, expect, it } from "vitest";
import type { FeeParameterRow } from "@/lib/fees/parameters";
import { ownerWhiteLandFees, whiteLandSettings } from "@/lib/fees/white-land";
import { yieldPercent } from "@/lib/net-income/calc";
import { forViewer } from "@/lib/shares/frozen";
import { lensFor } from "@/lib/shares/lens";
import { splitHalalas } from "@/lib/shares/rules";

/**
 * The hand calculations of docs/co-owned-shares.md, to the halala. If one of
 * these changes, the document must change with it.
 */

const eightParts = new Map([
  [
    "bld",
    {
      total: 8,
      holders: [
        { ownerId: "lead", name: "المالك الرئيسي", parts: 5 },
        { ownerId: "co", name: "الشريك", parts: 3 },
      ],
    },
  ],
]);
const co = lensFor("co", eightParts);
const lead = lensFor("lead", eightParts);

describe("Example 1: rounding with three holders", () => {
  it("1,000.02 over 4, 3 and 3 of 10: 400.01, 300.01 (Badr, first by name), 300.00", () => {
    const parts = splitHalalas(
      100_002,
      [
        { ownerId: "a", name: "أمين", parts: 4 },
        { ownerId: "saad", name: "سعد", parts: 3 },
        { ownerId: "badr", name: "بدر", parts: 3 },
      ],
      10,
    );
    expect(Object.fromEntries(parts)).toEqual({ a: 40_001, badr: 30_001, saad: 30_000 });
  });
});

describe("Example 2: net income, 5 of 8 and 3 of 8", () => {
  const whole = {
    collected: 5_500_050,
    expenses: 500_050,
    value: 100_000_000,
    purchase: 80_000_000,
  };

  it("the co-owner's figures", () => {
    const collected = co.part("bld", whole.collected);
    const expenses = co.part("bld", whole.expenses);
    const net = collected - expenses;
    expect([collected, expenses, net]).toEqual([2_062_518, 187_518, 1_875_000]);
    expect(co.part("bld", whole.value)).toBe(37_500_000);
    expect(co.part("bld", whole.purchase)).toBe(30_000_000);
    expect(yieldPercent(net, co.part("bld", whole.value))).toBe(5);
    expect(yieldPercent(net, co.part("bld", whole.purchase))).toBe(6.25);
    expect(co.share("bld")).toEqual({ parts: 3, total: 8 });
  });

  it("the lead owner's figures, with the leftover halalas", () => {
    const collected = lead.part("bld", whole.collected);
    const expenses = lead.part("bld", whole.expenses);
    expect([collected, expenses, collected - expenses]).toEqual([3_437_532, 312_532, 3_125_000]);
    expect(lead.part("bld", whole.value)).toBe(62_500_000);
    expect(lead.part("bld", whole.purchase)).toBe(50_000_000);
    expect(yieldPercent(collected - expenses, lead.part("bld", whole.value))).toBe(5);
  });
});

describe("Example 3: a net loss", () => {
  it("-0.05 splits as -0.04 to the lead owner and -0.01 to the co-owner", () => {
    expect(lead.part("bld", -5)).toBe(-4);
    expect(co.part("bld", -5)).toBe(-1);
  });
});

describe("Example 4: white land on a co-owned plot", () => {
  const row = (
    key: FeeParameterRow["key"],
    value: string,
    priorityCategory: number | null = null,
  ) =>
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
    row("WHITE_LAND_THRESHOLD_SQM", "5000.0000"),
  ]);
  const plot = { ownerId: "o1", city: "riyadh", approved: true, priorityCategory: 1 };

  it("3,000 m2 of their own counted, the co-owned 6,000 m2 pending, total SAR 0", () => {
    const r = ownerWhiteLandFees(
      "o1",
      [
        { ...plot, assetId: "own", code: "L-OWN", areaSqm: "3000.00", pricePerSqm: "1500.00" },
        {
          ...plot,
          assetId: "shared",
          code: "L-SHR",
          areaSqm: "6000.00",
          pricePerSqm: "1500.00",
          coOwned: true,
        },
      ],
      settings,
    );
    expect(r.countedAreaSqm).toBe("3000.00");
    expect(r.meetsThreshold).toBe(false);
    expect(r.totalFeeHalalas).toBe(0);
    expect(r.coOwnedPending).toBe(1);
    expect(r.plots.map((p) => p.status)).toEqual(["notDue", "coOwnedPending"]);
  });
});

describe("Example 5: a past month", () => {
  const month = {
    assetId: "bld",
    ownerId: "lead",
    rentDue: 1_000_001,
    rentCollected: 1_000_001,
    arrearsUpTo90: 0,
    arrearsUpTo365: 0,
    arrearsOver365: 0,
    whiteLandFee: 0,
    vacantFee: 0,
    incomeInMonth: 1_000_001,
    expensesInMonth: 0,
    netIncome12: 0,
    marketValue: null,
    purchasePrice: null,
    // Frozen with 5 and 3 of 8; today's shares (4 and 4) play no part.
    shares: {
      total: 8,
      holders: [
        { ownerId: "lead", parts: 5 },
        { ownerId: "co", parts: 3 },
      ],
    },
  };

  it("10,000.01 collected: 3,750.00 to the co-owner and 6,250.01 to the lead owner", () => {
    expect(forViewer([month], "co")[0].rentCollected).toBe(375_000);
    expect(forViewer([month], "lead")[0].rentCollected).toBe(625_001);
  });

  it("a month frozen before the shares were recorded: whole for the lead, hidden from the co-owner", () => {
    const before = { ...month, shares: null };
    expect(forViewer([before], "lead")[0].rentCollected).toBe(1_000_001);
    expect(forViewer([before], "co")).toEqual([]);
  });
});
