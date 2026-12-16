import { describe, expect, it } from "vitest";
import { monthlyCollection } from "@/lib/dashboard/overview";

/** The overview chart: rent due and collected per month, twelve months to today. */
describe("monthly collection", () => {
  const today = "2026-12-16";

  it("covers the twelve months ending with today's month, oldest first", () => {
    const months = monthlyCollection([], today);
    expect(months).toHaveLength(12);
    expect(months[0].month).toBe("2026-01");
    expect(months[11].month).toBe("2026-12");
    expect(months.every((m) => m.dueHalalas === 0 && m.collectedHalalas === 0)).toBe(true);
  });

  it("adds each instalment to the month it falls due in", () => {
    const months = monthlyCollection(
      [
        { dueDate: "2026-03-01", amountDue: 500_000, amountCollected: 500_000 },
        { dueDate: "2026-03-20", amountDue: 300_000, amountCollected: 100_000 },
        { dueDate: "2026-07-01", amountDue: 200_000, amountCollected: 0 },
      ],
      today,
    );
    const march = months.find((m) => m.month === "2026-03")!;
    expect(march).toEqual({ month: "2026-03", dueHalalas: 800_000, collectedHalalas: 600_000 });
    expect(months.find((m) => m.month === "2026-07")!.dueHalalas).toBe(200_000);
  });

  it("leaves out instalments after today and before the first month", () => {
    const months = monthlyCollection(
      [
        { dueDate: "2026-12-16", amountDue: 100_000, amountCollected: 0 },
        { dueDate: "2026-12-17", amountDue: 900_000, amountCollected: 0 },
        { dueDate: "2025-12-31", amountDue: 900_000, amountCollected: 900_000 },
      ],
      today,
    );
    expect(months[11].dueHalalas).toBe(100_000);
    expect(months.reduce((s, m) => s + m.dueHalalas, 0)).toBe(100_000);
  });

  it("does not let an overpaid instalment cover another one", () => {
    const months = monthlyCollection(
      [{ dueDate: "2026-05-01", amountDue: 100_000, amountCollected: 150_000 }],
      today,
    );
    expect(months[4].collectedHalalas).toBe(100_000);
  });

  it("crosses the year when today is early in the year", () => {
    const months = monthlyCollection([], "2027-02-03");
    expect(months[0].month).toBe("2026-03");
    expect(months[11].month).toBe("2027-02");
  });
});
