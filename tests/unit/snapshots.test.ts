import { describe, expect, it } from "vitest";
import { ageArrears, collectedBy } from "@/lib/leases/arrears";
import { monthMoney } from "@/lib/snapshots/figures";
import { monthEnd, monthsToFreeze, monthStart } from "@/lib/snapshots/months";

/**
 * Monthly snapshots (after-pilot item 10). Figures checked by hand; amounts in
 * halalas. Today is 18 December 2026 unless a test says otherwise.
 */

describe("month boundaries", () => {
  it("finds the first and last day of a month", () => {
    expect(monthStart("2026-12-18")).toBe("2026-12-01");
    expect(monthEnd("2026-11-01")).toBe("2026-11-30");
    expect(monthEnd("2026-12-01")).toBe("2026-12-31");
    expect(monthEnd("2026-02-01")).toBe("2026-02-28");
    expect(monthEnd("2028-02-01")).toBe("2028-02-29");
  });
});

describe("which months to freeze", () => {
  it("rebuilds the twelve complete months before today's month on the first run", () => {
    const months = monthsToFreeze([], "2026-12-18");
    expect(months.map((m) => m.month)).toEqual([
      "2025-12-01",
      "2026-01-01",
      "2026-02-01",
      "2026-03-01",
      "2026-04-01",
      "2026-05-01",
      "2026-06-01",
      "2026-07-01",
      "2026-08-01",
      "2026-09-01",
      "2026-10-01",
      "2026-11-01",
    ]);
    expect(months.every((m) => m.rebuilt)).toBe(true);
  });

  it("does nothing while the month just ended is frozen", () => {
    expect(monthsToFreeze(["2026-11-01"], "2026-12-18")).toEqual([]);
    expect(monthsToFreeze(["2026-11-01"], "2026-12-01")).toEqual([]);
  });

  it("freezes the month just ended on time, across the year end", () => {
    expect(monthsToFreeze(["2026-11-01"], "2027-01-01")).toEqual([
      { month: "2026-12-01", rebuilt: false },
    ]);
  });

  it("labels an older missed month as rebuilt", () => {
    expect(monthsToFreeze(["2026-09-01"], "2026-12-03")).toEqual([
      { month: "2026-10-01", rebuilt: true },
      { month: "2026-11-01", rebuilt: false },
    ]);
  });
});

describe("collected by a day", () => {
  it("counts a collection only from its collection date", () => {
    expect(collectedBy(1000, "2026-12-02", "2026-11-30")).toBe(0);
    expect(collectedBy(1000, "2026-11-30", "2026-11-30")).toBe(1000);
    expect(collectedBy(1000, null, "2026-11-30")).toBe(1000);
  });

  it("keeps arrears at a month end that were paid later", () => {
    // Due 1 September, 1,000.00 collected on 10 December.
    const paidLater = (day: string) => [
      {
        dueDate: "2026-09-01",
        amountDue: 100000,
        amountCollected: collectedBy(100000, "2026-12-10", day),
      },
    ];
    // 30 November: 90 days overdue, still in the first bucket.
    expect(ageArrears(paidLater("2026-11-30"), "2026-11-30")).toEqual({
      upTo90: 100000,
      upTo365: 0,
      over365: 0,
      total: 100000,
    });
    expect(ageArrears(paidLater("2026-12-18"), "2026-12-18").total).toBe(0);
  });
});

describe("money of a month", () => {
  const payments = [
    // Due and collected in November.
    {
      assetId: "A",
      dueDate: "2026-11-05",
      amountDue: 100000,
      amountCollected: 100000,
      collectionDate: "2026-11-06",
    },
    // Due in November, collected in December: due, not collected by month end.
    {
      assetId: "A",
      dueDate: "2026-11-20",
      amountDue: 50000,
      amountCollected: 50000,
      collectionDate: "2026-12-02",
    },
    // Due in October, collected in November: income only.
    {
      assetId: "A",
      dueDate: "2026-10-15",
      amountDue: 80000,
      amountCollected: 80000,
      collectionDate: "2026-11-10",
    },
    // Overpaid: collection capped at what was due, income counts all of it.
    {
      assetId: "A",
      dueDate: "2026-11-25",
      amountDue: 30000,
      amountCollected: 40000,
      collectionDate: "2026-11-26",
    },
    // Due on the last day, not collected.
    {
      assetId: "A",
      dueDate: "2026-11-30",
      amountDue: 20000,
      amountCollected: 0,
      collectionDate: null,
    },
    // Due in December: not November's.
    {
      assetId: "B",
      dueDate: "2026-12-01",
      amountDue: 70000,
      amountCollected: 0,
      collectionDate: null,
    },
  ];
  const expenses = [
    { assetId: "A", date: "2026-11-01", amount: 25000 },
    { assetId: "A", date: "2026-10-31", amount: 10000 },
    { assetId: "B", date: "2026-11-30", amount: 5000 },
  ];
  const money = monthMoney(payments, expenses, "2026-11-01", "2026-11-30");

  it("adds up rent due, collected, income and expenses for November", () => {
    // Due 1,000 + 500 + 300 + 200; collected 1,000 + 0 + 300 + 0;
    // income 1,000 + 800 + 400; expenses 250.
    expect(money.get("A")).toEqual({
      rentDue: 200000,
      rentCollected: 130000,
      incomeInMonth: 220000,
      expensesInMonth: 25000,
    });
    expect(money.get("B")).toEqual({
      rentDue: 0,
      rentCollected: 0,
      incomeInMonth: 0,
      expensesInMonth: 5000,
    });
  });
});
