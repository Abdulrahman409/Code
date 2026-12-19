import { describe, expect, it } from "vitest";
import { forViewer, frozenPart, readFrozenShares, storedHolders } from "@/lib/shares/frozen";
import { leftoverOrder } from "@/lib/shares/rules";

/**
 * Co-owned properties step 3: past months split by the shares frozen with
 * them. Numbers checked by hand.
 */

const money = {
  rentDue: 1_000_001,
  rentCollected: 800_000,
  arrearsUpTo90: 3,
  arrearsUpTo365: 0,
  arrearsOver365: 0,
  whiteLandFee: 0,
  vacantFee: 0,
  incomeInMonth: 800_000,
  expensesInMonth: 100_001,
  netIncome12: -5,
  marketValue: 100_000_000,
  purchasePrice: null as number | null,
};

// 5 of 8 to the lead, 3 of 8 to the co-owner, stored in leftover order.
const shares = {
  total: 8,
  holders: [
    { ownerId: "lead", parts: 5 },
    { ownerId: "co", parts: 3 },
  ],
};

type Row = typeof money & {
  assetId: string;
  ownerId: string;
  shares: typeof shares | null;
};

const row = (over: Partial<Row> = {}): Row => ({
  assetId: "a1",
  ownerId: "lead",
  shares: null,
  ...money,
  ...over,
});

describe("storing the holders", () => {
  it("keeps the leftover order: largest first, then by name", () => {
    const ordered = leftoverOrder([
      { ownerId: "x", name: "سامي", parts: 2 },
      { ownerId: "y", name: "أحمد", parts: 2 },
      { ownerId: "z", name: "منى", parts: 4 },
    ]);
    expect(storedHolders(ordered)).toEqual([
      { ownerId: "z", parts: 4 },
      { ownerId: "y", parts: 2 },
      { ownerId: "x", parts: 2 },
    ]);
  });

  it("reads back only a well-formed set of shares", () => {
    expect(readFrozenShares(8, shares.holders)).toEqual(shares);
    expect(readFrozenShares(null, null)).toBeNull();
    expect(readFrozenShares(8, [{ ownerId: "lead", parts: 8 }])).toBeNull();
    expect(readFrozenShares(9, shares.holders)).toBeNull();
    expect(
      readFrozenShares(8, [
        { ownerId: "lead", parts: "5" },
        { ownerId: "co", parts: 3 },
      ]),
    ).toBeNull();
  });
});

describe("the split", () => {
  it("1,000,001 halalas, 5 and 3 of 8: 625,000 and 375,000, the leftover 1 to the larger share", () => {
    // 1,000,001 x 5/8 = 625,000.625 -> 625,000; x 3/8 = 375,000.375 -> 375,000; 1 left.
    expect(frozenPart(1_000_001, shares, "lead")).toBe(625_001);
    expect(frozenPart(1_000_001, shares, "co")).toBe(375_000);
  });

  it("equal shares follow the stored order, not the names", () => {
    const even = {
      total: 2,
      holders: [
        { ownerId: "b", parts: 1 },
        { ownerId: "a", parts: 1 },
      ],
    };
    expect(frozenPart(3, even, "b")).toBe(2);
    expect(frozenPart(3, even, "a")).toBe(1);
  });
});

describe("what an owner sees", () => {
  it("staff see every row whole", () => {
    const rows = [row({ shares }), row({ assetId: "a2", ownerId: "other" })];
    const shown = forViewer(rows, null);
    expect(shown).toHaveLength(2);
    expect(shown[0].rentDue).toBe(1_000_001);
    expect(shown.every((r) => r.share === null)).toBe(true);
  });

  it("a co-owner sees their share of a co-owned month, and nothing of the rest", () => {
    const rows = [
      row({ shares }),
      // The lead owner's own property, not co-owned that month.
      row({ assetId: "a2" }),
      // Co-owned now, but frozen before the shares were recorded.
      row({ assetId: "a3", shares: null }),
    ];
    const shown = forViewer(rows, "co");
    expect(shown.map((r) => r.assetId)).toEqual(["a1"]);
    const [r] = shown;
    expect(r.share).toEqual({ parts: 3, total: 8 });
    expect(r.rentDue).toBe(375_000);
    expect(r.rentCollected).toBe(300_000);
    expect(r.arrearsUpTo90).toBe(1); // 3 x 3/8 = 1.125 -> 1; the lead gets 2
    expect(r.expensesInMonth).toBe(37_500);
    expect(r.netIncome12).toBe(-1); // 5 x 3/8 = 1.875 -> 1, given back negative
    expect(r.marketValue).toBe(37_500_000);
    expect(r.purchasePrice).toBeNull();
  });

  it("the lead owner sees their share of the co-owned month and the rest whole", () => {
    const shown = forViewer([row({ shares }), row({ assetId: "a2" })], "lead");
    expect(shown.map((r) => [r.assetId, r.rentDue, r.share])).toEqual([
      ["a1", 625_001, { parts: 5, total: 8 }],
      ["a2", 1_000_001, null],
    ]);
  });

  it("the shares always add up to the whole", () => {
    const lead = forViewer([row({ shares })], "lead")[0];
    const co = forViewer([row({ shares })], "co")[0];
    for (const k of ["rentDue", "arrearsUpTo90", "expensesInMonth", "netIncome12"] as const) {
      expect(lead[k] + co[k]).toBe(money[k]);
    }
  });
});
