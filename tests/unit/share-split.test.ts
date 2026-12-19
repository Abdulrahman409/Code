import { describe, expect, it } from "vitest";
import { lensFor, WHOLE } from "@/lib/shares/lens";
import { splitHalalas, type Holder } from "@/lib/shares/rules";

/** Money by share (co-owned properties step 2), with numbers worked by hand. */

const holders = (...h: [string, string, number][]): Holder[] =>
  h.map(([ownerId, name, parts]) => ({ ownerId, name, parts }));

describe("splitting an amount by share", () => {
  it("rounds each part down and gives the leftover to the largest share", () => {
    // SAR 100.01 in 3 of 8 and 5 of 8: 3,750.375 -> 3,750 and 6,250.625 -> 6,250;
    // one halala left goes to the 5 of 8.
    const out = splitHalalas(10_001, holders(["a", "أحمد", 3], ["b", "بدر", 5]), 8);
    expect(out.get("a")).toBe(3_750);
    expect(out.get("b")).toBe(6_251);
  });

  it("equal shares: the leftover goes by owner name", () => {
    // 100 halalas in thirds: 33 each, one left; "أحمد" comes before "بدر" and "خالد".
    const out = splitHalalas(100, holders(["k", "خالد", 1], ["b", "بدر", 1], ["a", "أحمد", 1]), 3);
    expect([out.get("a"), out.get("b"), out.get("k")]).toEqual([34, 33, 33]);
    // Two left over: the first two by name.
    const two = splitHalalas(101, holders(["k", "خالد", 1], ["b", "بدر", 1], ["a", "أحمد", 1]), 3);
    expect([two.get("a"), two.get("b"), two.get("k")]).toEqual([34, 34, 33]);
  });

  it("the parts always add up to the whole amount", () => {
    const h = holders(["a", "أ", 7], ["b", "ب", 11], ["c", "ج", 13], ["d", "د", 1]);
    for (const amount of [0, 1, 2, 31, 999, 123_457, 98_765_432_109]) {
      const out = splitHalalas(amount, h, 32);
      expect(
        [...out.values()].reduce((s, v) => s + v, 0),
        String(amount),
      ).toBe(amount);
    }
  });

  it("a negative amount is split by its size", () => {
    const out = splitHalalas(-10_001, holders(["a", "أحمد", 3], ["b", "بدر", 5]), 8);
    expect(out.get("a")).toBe(-3_750);
    expect(out.get("b")).toBe(-6_251);
  });

  it("very large amounts stay exact", () => {
    // SAR 90 trillion x 999,999 parts passes the largest exact JavaScript number.
    const out = splitHalalas(
      9_000_000_000_000_000,
      holders(["a", "أ", 999_999], ["b", "ب", 1]),
      1_000_000,
    );
    expect(out.get("b")).toBe(9_000_000_000);
    expect(out.get("a")).toBe(8_999_991_000_000_000);
  });
});

describe("the share lens", () => {
  const properties = new Map([
    ["p1", { total: 8, holders: holders(["me", "أحمد", 3], ["other", "بدر", 5]) }],
  ]);
  const lens = lensFor("me", properties, new Map([["other", "بدر"]]));

  it("splits amounts on co-owned properties and leaves others whole", () => {
    expect(lens.part("p1", 10_001)).toBe(3_750);
    expect(lens.part("p2", 10_001)).toBe(10_001);
    expect(lens.share("p1")).toEqual({ parts: 3, total: 8 });
    expect(lens.share("p2")).toBeNull();
    expect(lens.name("other")).toBe("بدر");
  });

  it("the other holder's lens gets the rest", () => {
    const theirs = lensFor("other", properties);
    expect(theirs.part("p1", 10_001) + lens.part("p1", 10_001)).toBe(10_001);
  });

  it("staff see every amount whole", () => {
    expect(WHOLE.part("p1", 10_001)).toBe(10_001);
    expect(WHOLE.share("p1")).toBeNull();
  });
});
