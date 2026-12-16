import { describe, expect, it } from "vitest";
import { longDates, riyadhHour } from "@/lib/leases/format";

/** The owner page heading's dates, in both calendars (Umm al-Qura for Hijri). */
describe("long dates", () => {
  it("writes the day in Gregorian and Hijri, with Western digits", () => {
    expect(longDates("2026-12-16", "ar")).toEqual({
      gregorian: "الأربعاء، 16 ديسمبر 2026",
      hijri: "7 رجب 1448 هـ",
    });
  });
  it("does not move the day in any time zone", () => {
    expect(longDates("2026-01-01", "en").gregorian).toContain("1 January 2026");
  });
});

describe("hour in Riyadh", () => {
  it("is three hours ahead of UTC", () => {
    expect(riyadhHour(new Date("2026-12-16T06:30:00Z"))).toBe(9);
    expect(riyadhHour(new Date("2026-12-16T22:00:00Z"))).toBe(1);
  });
});
