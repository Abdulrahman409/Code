import { describe, expect, it } from "vitest";
import {
  ageArrears,
  expiryState,
  overlaps,
  unitOccupancy,
  type PaymentLine,
} from "@/lib/leases/arrears";
import { addMonths, todayInRiyadh } from "@/lib/leases/dates";
import { fromHalalas, toHalalas } from "@/lib/leases/money";
import { buildSchedule, ScheduleError, termRent } from "@/lib/leases/schedule";

/**
 * Phase 4 done when: each lease's arrears match a manual calculation on test
 * data. Every expected figure below is worked out by hand in the comment
 * next to it.
 */

const sar = (text: string) => toHalalas(text);
const show = (s: ReturnType<typeof buildSchedule>) =>
  s.map((p) => [p.dueDate, fromHalalas(p.amountDue)]);

describe("money in halalas", () => {
  it("converts both ways without floating point", () => {
    expect(toHalalas("60000.00")).toBe(6_000_000);
    expect(toHalalas("0.5")).toBe(50);
    expect(toHalalas("12")).toBe(1200);
    expect(fromHalalas(833_337)).toBe("8333.37");
    expect(() => toHalalas("1.234")).toThrow();
  });
});

describe("dates", () => {
  it("adds months, using the last day of a shorter month", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-01-31", 2)).toBe("2026-03-31");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
  });

  it("reads today in Riyadh, three hours ahead of UTC", () => {
    expect(todayInRiyadh(new Date("2026-12-15T21:30:00Z"))).toBe("2026-12-16");
    expect(todayInRiyadh(new Date("2026-12-15T20:59:00Z"))).toBe("2026-12-15");
  });
});

describe("payment schedule (decided 15 December 2026)", () => {
  it("one year, quarterly: four equal payments at the start of each quarter", () => {
    // 60,000 / 4 = 15,000 each, due 1 Jan, 1 Apr, 1 Jul, 1 Oct.
    const s = buildSchedule("2026-01-01", "2026-12-31", sar("60000"), "QUARTERLY");
    expect(show(s)).toEqual([
      ["2026-01-01", "15000.00"],
      ["2026-04-01", "15000.00"],
      ["2026-07-01", "15000.00"],
      ["2026-10-01", "15000.00"],
    ]);
  });

  it("each frequency splits the annual rent equally", () => {
    // 120,000: monthly 10,000 x 12; half-yearly 60,000 x 2; annual 120,000 x 1.
    const monthly = buildSchedule("2026-03-10", "2027-03-09", sar("120000"), "MONTHLY");
    expect(monthly).toHaveLength(12);
    expect(new Set(monthly.map((p) => p.amountDue))).toEqual(new Set([sar("10000")]));
    expect(monthly[11].dueDate).toBe("2027-02-10");
    expect(show(buildSchedule("2026-03-10", "2027-03-09", sar("120000"), "SEMI_ANNUAL"))).toEqual([
      ["2026-03-10", "60000.00"],
      ["2026-09-10", "60000.00"],
    ]);
    expect(show(buildSchedule("2026-03-10", "2027-03-09", sar("120000"), "ANNUAL"))).toEqual([
      ["2026-03-10", "120000.00"],
    ]);
  });

  it("14 months paid quarterly: the last payment covers two months", () => {
    // Four full quarters of 15,000, then 1 Jan to 28 Feb 2027 = 2 months
    // = 2/12 x 60,000 = 10,000. Term rent 70,000.
    const s = buildSchedule("2026-01-01", "2027-02-28", sar("60000"), "QUARTERLY");
    expect(show(s)).toEqual([
      ["2026-01-01", "15000.00"],
      ["2026-04-01", "15000.00"],
      ["2026-07-01", "15000.00"],
      ["2026-10-01", "15000.00"],
      ["2027-01-01", "10000.00"],
    ]);
    expect(fromHalalas(termRent(s))).toBe("70000.00");
  });

  it("a short last period in days counts as a share of that month", () => {
    // 12,000 a year = 1,000 a month. 1 to 15 January = 15 of January's 31 days:
    // 1,000 x 15 / 31 = 483.870... = 483.87.
    const s = buildSchedule("2026-01-01", "2026-01-15", sar("12000"), "MONTHLY");
    expect(show(s)).toEqual([["2026-01-01", "483.87"]]);
    // 1 Jan to 15 Feb monthly: 1,000 for January, then 15 of February's 28 days:
    // 1,000 x 15 / 28 = 535.714... ; term = 1,535.714... = 1,535.71.
    const t = buildSchedule("2026-01-01", "2026-02-15", sar("12000"), "MONTHLY");
    expect(show(t)).toEqual([
      ["2026-01-01", "1000.00"],
      ["2026-02-01", "535.71"],
    ]);
  });

  it("leftover halalas go on the last payment so the total is exact", () => {
    // 100,000 / 12 = 8,333.333... ; eleven payments of 8,333.33 = 91,666.63;
    // last = 100,000 - 91,666.63 = 8,333.37.
    const s = buildSchedule("2026-01-01", "2026-12-31", sar("100000"), "MONTHLY");
    expect(s.slice(0, 11).every((p) => p.amountDue === sar("8333.33"))).toBe(true);
    expect(fromHalalas(s[11].amountDue)).toBe("8333.37");
    expect(fromHalalas(termRent(s))).toBe("100000.00");
  });

  it("a start on the 31st falls due on the last day of shorter months", () => {
    // 31 Jan + 1 month = 28 Feb; + 2 months = 31 Mar. 12,000 a year = 1,000 a month.
    const s = buildSchedule("2026-01-31", "2026-04-29", sar("12000"), "MONTHLY");
    expect(show(s)).toEqual([
      ["2026-01-31", "1000.00"],
      ["2026-02-28", "1000.00"],
      ["2026-03-31", "1000.00"],
    ]);
  });

  it("refuses an end date before the start", () => {
    expect(() => buildSchedule("2026-05-01", "2026-04-30", sar("1000"), "MONTHLY")).toThrow(
      ScheduleError,
    );
  });
});

describe("arrears and ageing (FR-09)", () => {
  const today = "2026-12-15";
  const line = (dueDate: string, due: string, collected = "0"): PaymentLine => ({
    dueDate,
    amountDue: sar(due),
    amountCollected: sar(collected),
  });

  it("the demo lease: two quarters paid, two overdue", () => {
    // 1 Jul to 15 Dec = 30 (Jul rest) + 31 + 31 + 30 + 31 + 14 = 167 days -> 91 to 365.
    // 1 Oct to 15 Dec = 30 + 30 + 15 = 75 days -> up to 90.
    const ageing = ageArrears(
      [
        line("2026-01-01", "15000", "15000"),
        line("2026-04-01", "15000", "15000"),
        line("2026-07-01", "15000"),
        line("2026-10-01", "15000"),
      ],
      today,
    );
    expect(ageing).toEqual({
      upTo90: sar("15000"),
      upTo365: sar("15000"),
      over365: 0,
      total: sar("30000"),
    });
  });

  it("partial collection: only what is still owed counts, by its due date", () => {
    // Due 1 Dec 2025, 10,000, 4,000 collected: 6,000 owed, 379 days -> over 365.
    expect(ageArrears([line("2025-12-01", "10000", "4000")], today)).toMatchObject({
      over365: sar("6000"),
      total: sar("6000"),
    });
  });

  it("puts the boundaries in the right bucket", () => {
    // 15 Dec minus 90 days = 16 Sep; minus 91 = 15 Sep; minus 365 = 15 Dec 2025.
    const a = ageArrears(
      [
        line("2026-12-15", "1"), // due today: not overdue
        line("2026-12-14", "2"), // 1 day
        line("2026-09-16", "4"), // 90 days
        line("2026-09-15", "8"), // 91 days
        line("2025-12-15", "16"), // 365 days
        line("2025-12-14", "32"), // 366 days
      ],
      today,
    );
    expect(a).toEqual({
      upTo90: sar("6"),
      upTo365: sar("24"),
      over365: sar("32"),
      total: sar("62"),
    });
  });

  it("the buckets always add up to the total", () => {
    const lines = Array.from({ length: 40 }, (_, i) =>
      line(addMonths("2024-01-07", i), String(1000 + i * 37), i % 3 === 0 ? "500" : "0"),
    );
    const a = ageArrears(lines, today);
    expect(a.upTo90 + a.upTo365 + a.over365).toBe(a.total);
    expect(a.total).toBeGreaterThan(0);
  });
});

describe("occupancy from leases (decided 15 December 2026)", () => {
  const manual = { occupancy: "VACANT" as const, vacancyStartDate: "2026-03-01" };
  const today = "2026-12-15";

  it("a running lease makes the unit occupied", () => {
    expect(
      unitOccupancy([{ startDate: "2026-01-01", endDate: "2026-12-31" }], manual, today),
    ).toEqual({ occupancy: "OCCUPIED", vacancyStartDate: null, fromLeases: true });
  });

  it("after the last lease ends the unit is vacant from the next day", () => {
    expect(
      unitOccupancy(
        [
          { startDate: "2025-01-01", endDate: "2025-06-30" },
          { startDate: "2025-07-01", endDate: "2026-06-30" },
        ],
        manual,
        today,
      ),
    ).toEqual({ occupancy: "VACANT", vacancyStartDate: "2026-07-01", fromLeases: true });
  });

  it("no lease yet (or only a future one): the values entered by hand stay", () => {
    expect(unitOccupancy([], manual, today)).toEqual({ ...manual, fromLeases: false });
    expect(
      unitOccupancy([{ startDate: "2027-01-01", endDate: "2027-12-31" }], manual, today),
    ).toEqual({ ...manual, fromLeases: false });
  });
});

describe("expiry alerts (FR-08) and overlaps", () => {
  const today = "2026-12-15";
  it("ended, ending within 90 days, or neither", () => {
    expect(expiryState({ startDate: "2025-01-01", endDate: "2026-12-14" }, false, today)).toBe(
      "ended",
    );
    // 15 Dec + 90 days = 15 Mar 2027.
    expect(expiryState({ startDate: "2026-01-01", endDate: "2027-03-15" }, false, today)).toBe(
      "endingSoon",
    );
    expect(expiryState({ startDate: "2026-01-01", endDate: "2027-03-16" }, false, today)).toBe(
      null,
    );
    // A renewed lease follows: no alert.
    expect(expiryState({ startDate: "2025-01-01", endDate: "2026-12-14" }, true, today)).toBe(null);
  });

  it("two terms overlap when they share a day", () => {
    const a = { startDate: "2026-01-01", endDate: "2026-12-31" };
    expect(overlaps(a, { startDate: "2026-12-31", endDate: "2027-06-30" })).toBe(true);
    expect(overlaps(a, { startDate: "2027-01-01", endDate: "2027-06-30" })).toBe(false);
  });
});
