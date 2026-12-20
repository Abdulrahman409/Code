import { describe, expect, it } from "vitest";
import {
  addUp,
  addUpShared,
  availableNights,
  bookingShares,
  bookingWithin,
  byPlatform,
  monthsBetween,
  rangesOverlap,
  shareFigures,
  shortTermOnDay,
  unitMonth,
  type StayBooking,
} from "@/lib/shortterm/calc";

// Every figure below is worked out by hand. Amounts in halalas.
const stay = (
  platform: string,
  checkIn: string,
  checkOut: string,
  gross: number,
  commission: number,
  cancelled = false,
): StayBooking => ({ platform, checkIn, checkOut, gross, commission, cancelled });

describe("months and nights", () => {
  it("lists months across a year end", () => {
    expect(monthsBetween("2026-11", "2027-02")).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });

  it("counts available nights from the start date, up to the day before the end date", () => {
    // From 10 January, open: nights 10 to 31 January = 22; all of February = 28.
    const open = [{ startDate: "2027-01-10", endDate: null }];
    expect(availableNights(open, "2027-01")).toBe(22);
    expect(availableNights(open, "2027-02")).toBe(28);
    expect(availableNights(open, "2026-12")).toBe(0);
    // 1 December to 16 January: nights 1 to 15 January = 15.
    const closed = [{ startDate: "2026-12-01", endDate: "2027-01-16" }];
    expect(availableNights(closed, "2027-01")).toBe(15);
    expect(availableNights(closed, "2026-12")).toBe(31);
    // Two periods in one month add up: 1 to 5 (4 nights) and 20 open (12 nights).
    const two = [
      { startDate: "2027-01-01", endDate: "2027-01-05" },
      { startDate: "2027-01-20", endDate: null },
    ];
    expect(availableNights(two, "2027-01")).toBe(16);
  });
});

describe("splitting a booking", () => {
  it("splits nights, amount and commission at the month end", () => {
    // Nights 30 and 31 January and 1 February: 2 in January, 1 in February.
    // 1,000 SAR: two thirds is 666.666 → 666.67, the rest 333.33.
    expect(bookingShares(stay("Airbnb", "2027-01-30", "2027-02-02", 100000, 15000))).toEqual([
      { month: "2027-01", nights: 2, gross: 66667, commission: 10000 },
      { month: "2027-02", nights: 1, gross: 33333, commission: 5000 },
    ]);
  });

  it("keeps the parts adding up to the whole over three months", () => {
    // 31 January to 2 March: 1 + 28 + 1 = 30 nights, 1 SAR (100 halalas).
    // Running rounding: 100×1/30 = 3.33 → 3; 100×29/30 = 96.67 → 97, so 94; the rest 3.
    const shares = bookingShares(stay("Gathern", "2027-01-31", "2027-03-02", 100, 0));
    expect(shares.map((s) => [s.month, s.nights, s.gross])).toEqual([
      ["2027-01", 1, 3],
      ["2027-02", 28, 94],
      ["2027-03", 1, 3],
    ]);
    expect(shares.reduce((a, s) => a + s.gross, 0)).toBe(100);
  });

  it("counts a cancelled booking's amount in its check-in month, with no nights", () => {
    expect(bookingShares(stay("Booking", "2027-01-28", "2027-02-03", 10000, 500, true))).toEqual([
      { month: "2027-01", nights: 0, gross: 10000, commission: 500 },
    ]);
  });
});

describe("one unit's month", () => {
  // Short-term from 10 January 2027.
  const periods = [{ startDate: "2027-01-10", endDate: null }];
  const bookings = [
    stay("Airbnb", "2027-01-10", "2027-01-14", 160000, 24000), // 4 nights
    stay("Gathern", "2027-01-20", "2027-01-25", 250000, 37500), // 5 nights
    stay("Booking", "2027-01-28", "2027-01-30", 10000, 0, true), // cancelled, fee kept
    stay("Airbnb", "2027-01-30", "2027-02-02", 100000, 15000), // 2 nights + 1 night
  ];

  it("works out January", () => {
    // Nights 4 + 5 + 0 + 2 = 11 of 22. Revenue 1,600 + 2,500 + 100 + 666.67 = 4,866.67.
    // Commission 240 + 375 + 0 + 100 = 715. Expenses 300.
    // Average rate 4,866.67 ÷ 11 = 442.4245 → 442.42; per available night ÷ 22 = 221.21.
    expect(unitMonth({ periods, bookings, expenses: 30000 }, "2027-01")).toEqual({
      bookedNights: 11,
      availableNights: 22,
      gross: 486667,
      commission: 71500,
      expenses: 30000,
      occupancy: 0.5,
      averageRate: 44242,
      revenuePerNight: 22121,
      netAfterCommission: 415167,
      netIncome: 385167,
    });
  });

  it("works out February from the booking that crossed the month end", () => {
    // 1 night of 28; 333.33 revenue, 50 commission, no expenses.
    const feb = unitMonth({ periods, bookings, expenses: 0 }, "2027-02");
    expect(feb).toMatchObject({
      bookedNights: 1,
      availableNights: 28,
      gross: 33333,
      commission: 5000,
      averageRate: 33333,
      revenuePerNight: 1190, // 333.33 ÷ 28 = 11.904 → 11.90
      netIncome: 28333,
    });
    expect(feb.occupancy).toBeCloseTo(1 / 28, 10);
  });

  it("leaves the measures empty in a month before the unit was short-term", () => {
    expect(unitMonth({ periods, bookings: [], expenses: 5000 }, "2026-12")).toEqual({
      bookedNights: 0,
      availableNights: 0,
      gross: 0,
      commission: 0,
      expenses: 5000,
      occupancy: null,
      averageRate: null,
      revenuePerNight: null,
      netAfterCommission: 0,
      netIncome: -5000,
    });
  });

  it("splits January by platform, largest revenue first", () => {
    expect(byPlatform(bookings, "2027-01")).toEqual([
      { platform: "Gathern", nights: 5, gross: 250000 },
      { platform: "Airbnb", nights: 6, gross: 226667 },
      { platform: "Booking", nights: 0, gross: 10000 },
    ]);
  });
});

describe("adding units up", () => {
  it("works the measures out from the sums, not by averaging them", () => {
    // Unit A: 11 of 22 nights, 4,866.67. Unit B: 30 of 31 nights, 9,000.
    // Together: 41 of 53 nights; 13,866.67 ÷ 41 = 338.21; ÷ 53 = 261.64.
    const total = addUp([
      { bookedNights: 11, availableNights: 22, gross: 486667, commission: 71500, expenses: 30000 },
      { bookedNights: 30, availableNights: 31, gross: 900000, commission: 135000, expenses: 0 },
    ]);
    expect(total).toMatchObject({
      bookedNights: 41,
      availableNights: 53,
      gross: 1386667,
      commission: 206500,
      averageRate: 33821,
      revenuePerNight: 26164,
      netAfterCommission: 1180167,
      netIncome: 1150167,
    });
    expect(total.occupancy).toBeCloseTo(41 / 53, 10);
  });
});

describe("date ranges", () => {
  it("treats the end day as outside the range", () => {
    // A lease to 9 January (stored as end 10 January exclusive) and short-term from 10 January.
    expect(rangesOverlap("2026-01-10", "2027-01-10", "2027-01-10", null)).toBe(false);
    expect(rangesOverlap("2026-01-10", "2027-01-11", "2027-01-10", null)).toBe(true);
    expect(rangesOverlap("2027-02-01", null, "2027-01-10", null)).toBe(true);
    expect(rangesOverlap("2027-01-01", "2027-01-05", "2027-01-20", "2027-02-01")).toBe(false);
  });
});

describe("figures by share", () => {
  it("splits the money and keeps the nights and rates of the whole property", () => {
    // One third of 10 nights at 3000.00 gross, 450.00 commission, 300.00 expenses.
    const whole = {
      bookedNights: 10,
      availableNights: 20,
      gross: 300000,
      commission: 45000,
      expenses: 30000,
    };
    const third = (h: number) => Math.round(h / 3);
    const f = shareFigures(whole, third);
    expect(f.bookedNights).toBe(10);
    expect(f.occupancy).toBe(0.5);
    expect(f.averageRate).toBe(30000); // 3000.00 / 10, from the whole
    expect(f.revenuePerNight).toBe(15000);
    expect(f.gross).toBe(100000);
    expect(f.commission).toBe(15000);
    expect(f.expenses).toBe(10000);
    expect(f.netAfterCommission).toBe(85000);
    expect(f.netIncome).toBe(75000);

    // Adding a unit held whole: 5 of 10 nights at 1000.00, no commission.
    const other = {
      bookedNights: 5,
      availableNights: 10,
      gross: 100000,
      commission: 0,
      expenses: 0,
    };
    const total = addUpShared([
      { whole, shared: f },
      { whole: other, shared: shareFigures(other, (h) => h) },
    ]);
    expect(total.occupancy).toBe(0.5); // 15 / 30
    expect(total.averageRate).toBe(26667); // 4000.00 / 15, rounded
    expect(total.gross).toBe(200000);
    expect(total.netIncome).toBe(175000);
  });
});

describe("a booking within a range of days", () => {
  it("shares by nights, matching the month split at month ends", () => {
    // 28 November to 3 December: 5 nights, 1,000.00 and 100.00.
    const b = stay("Gathern", "2026-11-28", "2026-12-03", 100000, 10000);
    // 20 November to 30 November inclusive: nights 28, 29, 30 = 3 of 5.
    expect(bookingWithin(b, "2026-11-20", "2026-12-01")).toEqual({
      nights: 3,
      gross: 60000,
      commission: 6000,
    });
    // The same as the November share of the month split.
    expect(bookingShares(b)[0]).toMatchObject({ nights: 3, gross: 60000, commission: 6000 });
    // From 2 December: the night of 2 December only, 1 of 5.
    expect(bookingWithin(b, "2026-12-02", "2027-01-01")).toEqual({
      nights: 1,
      gross: 20000,
      commission: 2000,
    });
    // Before and after the stay: nothing.
    expect(bookingWithin(b, "2026-10-01", "2026-11-28").nights).toBe(0);
    expect(bookingWithin(b, "2026-12-03", "2027-01-01").gross).toBe(0);
  });

  it("rounds so that adjoining ranges add up to the whole", () => {
    // 3 nights, 100.00: 33.33, 33.34, 33.33 by cumulative rounding.
    const b = stay("Airbnb", "2027-01-01", "2027-01-04", 10000, 0);
    const parts = [
      bookingWithin(b, "2027-01-01", "2027-01-02").gross,
      bookingWithin(b, "2027-01-02", "2027-01-03").gross,
      bookingWithin(b, "2027-01-03", "2027-01-04").gross,
    ];
    expect(parts).toEqual([3333, 3334, 3333]);
  });

  it("counts a cancelled booking whole when its check-in is in the range", () => {
    const b = stay("Gathern", "2026-11-20", "2026-11-22", 20000, 0, true);
    expect(bookingWithin(b, "2026-11-01", "2026-12-01")).toEqual({
      nights: 0,
      gross: 20000,
      commission: 0,
    });
    expect(bookingWithin(b, "2026-11-21", "2026-12-01").gross).toBe(0);
  });
});

describe("short-term on a day", () => {
  it("counts the start day and not the end day", () => {
    const periods = [{ startDate: "2026-11-16", endDate: "2027-01-01" }];
    expect(shortTermOnDay(periods, "2026-11-15")).toBe(false);
    expect(shortTermOnDay(periods, "2026-11-16")).toBe(true);
    expect(shortTermOnDay(periods, "2026-12-31")).toBe(true);
    expect(shortTermOnDay(periods, "2027-01-01")).toBe(false);
    expect(shortTermOnDay([{ startDate: "2026-11-16", endDate: null }], "2030-01-01")).toBe(true);
  });
});
