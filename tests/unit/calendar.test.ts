import { describe, expect, it } from "vitest";
import { isPrivateAddress } from "@/lib/calendar/fetch";
import { allowedCalendarHosts, calendarHost, checkCalendarUrl } from "@/lib/calendar/hosts";
import { CalendarFormatError, readCalendar } from "@/lib/calendar/ical";
import {
  findClashes,
  maskedLink,
  refreshMinutes,
  takenNights,
  type Night,
} from "@/lib/calendar/service";
import { sampleCalendar } from "@/lib/calendar/source";

// Invented calendar files in the shape the apps export. The names in the
// notes are made up, to show that nothing of them is returned.
const AIRBNB = [
  "BEGIN:VCALENDAR",
  "PRODID:-//Airbnb Inc//Hosting Calendar 1.0//EN",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "DTEND;VALUE=DATE:20270108",
  "DTSTART;VALUE=DATE:20270105",
  "UID:aaa111@airbnb.com",
  "DESCRIPTION:Reservation URL: https://www.airbnb.com/hosting/reservations/",
  " details/XXXX\\nPhone Number (Last 4 Digits): 0000",
  "SUMMARY:Reserved",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTEND;VALUE=DATE:20270112",
  "DTSTART;VALUE=DATE:20270110",
  "UID:aaa222@airbnb.com",
  "SUMMARY:Airbnb (Not available)",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("reading a calendar file", () => {
  it("keeps the dates and the kind, and nothing from the title or notes", () => {
    const blocks = readCalendar(AIRBNB);
    expect(blocks).toEqual([
      { uid: "aaa111@airbnb.com", start: "2027-01-05", end: "2027-01-08", kind: "RESERVED" },
      { uid: "aaa222@airbnb.com", start: "2027-01-10", end: "2027-01-12", kind: "CLOSED" },
    ]);
    expect(JSON.stringify(blocks)).not.toMatch(/Phone|0000|reservations/);
  });

  it("reads date-times by their date, gives one night when there is no end, and skips cancelled entries", () => {
    const text = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:b1",
      "DTSTART:20270301T140000Z",
      "DTEND:20270303T110000Z",
      "SUMMARY:CLOSED - Not available",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:b2",
      "DTSTART;VALUE=DATE:20270210",
      "SUMMARY:Guest stay",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:b3",
      "DTSTART;VALUE=DATE:20270401",
      "DTEND;VALUE=DATE:20270403",
      "STATUS:CANCELLED",
      "SUMMARY:Reserved",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:b4",
      "DTSTART;VALUE=DATE:20271340",
      "SUMMARY:Reserved",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\n");
    expect(readCalendar(text)).toEqual([
      { uid: "b2", start: "2027-02-10", end: "2027-02-11", kind: "UNKNOWN" },
      { uid: "b1", start: "2027-03-01", end: "2027-03-03", kind: "CLOSED" },
    ]);
  });

  it("reads Arabic titles", () => {
    const text =
      "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:c1\nDTSTART;VALUE=DATE:20270501\nDTEND;VALUE=DATE:20270502\nSUMMARY:محجوز\nEND:VEVENT\nEND:VCALENDAR";
    expect(readCalendar(text)[0]?.kind).toBe("RESERVED");
  });

  it("refuses a file that is not a calendar, and accepts an empty calendar", () => {
    expect(() => readCalendar("<html>Sign in</html>")).toThrow(CalendarFormatError);
    expect(readCalendar("BEGIN:VCALENDAR\nEND:VCALENDAR")).toEqual([]);
  });
});

describe("which links are accepted", () => {
  const hosts = ["airbnb.com", "booking.com"];
  const ok = (u: string) => "url" in checkCalendarUrl(u, hosts);
  const problem = (u: string) => {
    const r = checkCalendarUrl(u, hosts);
    return "problem" in r ? r.problem : null;
  };

  it("accepts https links on a listed app or its sub-domain", () => {
    expect(ok("https://www.airbnb.com/calendar/ical/123.ics?s=abc")).toBe(true);
    expect(ok("  https://admin.booking.com/hotel/ical.html?t=abc ")).toBe(true);
    expect(ok("https://airbnb.com/x.ics")).toBe(true);
  });

  it("refuses anything else", () => {
    expect(problem("http://www.airbnb.com/x.ics")).toBe("https");
    expect(problem("https://airbnb.com.example.org/x.ics")).toBe("host");
    expect(problem("https://notairbnb.com/x.ics")).toBe("host");
    expect(problem("https://localhost/x.ics")).toBe("host");
    expect(problem("https://10.0.0.5/x.ics")).toBe("host");
    expect(problem("https://user:pw@www.airbnb.com/x.ics")).toBe("format");
    expect(problem("https://www.airbnb.com:8443/x.ics")).toBe("format");
    expect(problem("file:///etc/passwd")).toBe("https");
    expect(problem("not a link")).toBe("format");
  });

  it("names the app, and reads the list from the setting", () => {
    expect(calendarHost(new URL("https://www.airbnb.com/x.ics"), hosts)).toBe("airbnb.com");
    expect(allowedCalendarHosts(" Example.com , other.sa ")).toEqual(["example.com", "other.sa"]);
    expect(allowedCalendarHosts("")).toContain("airbnb.com");
    expect(allowedCalendarHosts(undefined)).toContain("gathern.co");
  });

  it("never fetches an address inside the machine or the office network", () => {
    for (const a of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "192.168.1.10",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:10.0.0.1",
      "not-an-address",
    ]) {
      expect(isPrivateAddress(a), a).toBe(true);
    }
    for (const a of ["8.8.8.8", "172.32.0.1", "2a00:1450:4001::1", "::ffff:8.8.8.8"]) {
      expect(isPrivateAddress(a), a).toBe(false);
    }
  });
});

describe("possible double bookings", () => {
  const night = (over: Partial<Night>): Night => ({
    unitId: "u1",
    linkId: "l1",
    host: "airbnb.com",
    start: "2027-01-05",
    end: "2027-01-08",
    kind: "RESERVED",
    ...over,
  });

  it("two apps both showing a booking on the same nights of one unit", () => {
    const clashes = findClashes([
      night({}),
      night({ linkId: "l2", host: "booking.com", start: "2027-01-07", end: "2027-01-10" }),
    ]);
    expect(clashes).toEqual([
      {
        unitId: "u1",
        start: "2027-01-07",
        end: "2027-01-08",
        hosts: ["airbnb.com", "booking.com"],
      },
    ]);
  });

  it("not when one leaves the day the other arrives, or the other app only shows closed days, or it is another unit or the same link", () => {
    expect(
      findClashes([night({}), night({ linkId: "l2", start: "2027-01-08", end: "2027-01-09" })]),
    ).toEqual([]);
    expect(findClashes([night({}), night({ linkId: "l2", kind: "CLOSED" })])).toEqual([]);
    expect(findClashes([night({}), night({ linkId: "l2", kind: "UNKNOWN" })])).toEqual([]);
    expect(findClashes([night({}), night({ linkId: "l2", unitId: "u2" })])).toEqual([]);
    expect(findClashes([night({}), night({})])).toEqual([]);
  });
});

describe("taken nights in a window", () => {
  it("counts each night once per unit, inside the window only", () => {
    const n = (over: Partial<Night>): Night => ({
      unitId: "u1",
      linkId: "l1",
      host: "airbnb.com",
      start: "2027-01-05",
      end: "2027-01-08",
      kind: "RESERVED",
      ...over,
    });
    const taken = takenNights(
      [
        n({}), // 5, 6, 7
        n({ linkId: "l2", kind: "CLOSED", start: "2027-01-07", end: "2027-01-10" }), // 7, 8, 9
        n({ start: "2026-12-30", end: "2027-01-02" }), // only 1 January is inside
        n({ start: "2027-01-30", end: "2027-02-03" }), // only 30 January is inside
        n({ unitId: "u2", start: "2027-02-01", end: "2027-02-05" }), // outside
      ],
      "2027-01-01",
      "2027-01-31",
    );
    expect(taken.get("u1")).toBe(7);
    expect(taken.has("u2")).toBe(false);
  });
});

describe("the sample source for the demo", () => {
  it("makes a calendar from the link, with no download", () => {
    const text = sampleCalendar(
      "https://www.airbnb.com/calendar/ical/1.ics?stays=2+3&closed=10+2",
      "2027-01-01",
    );
    expect(readCalendar(text).map((b) => [b.start, b.end, b.kind])).toEqual([
      ["2027-01-03", "2027-01-06", "RESERVED"],
      ["2027-01-11", "2027-01-13", "CLOSED"],
    ]);
    expect(readCalendar(sampleCalendar("https://www.airbnb.com/a.ics", "2027-01-01"))).toHaveLength(
      4,
    );
    expect(() => sampleCalendar("https://www.airbnb.com/missing.ics")).toThrow();
  });
});

describe("small helpers", () => {
  it("hides the secret part of a link", () => {
    const shown = maskedLink("https://www.airbnb.com/calendar/ical/123456789.ics?s=secretsecret");
    expect(shown).toBe("www.airbnb.com/…89.ics");
    expect(shown).not.toContain("secret");
  });

  it("refresh interval: 180 minutes unless set, never under 15", () => {
    expect(refreshMinutes(undefined)).toBe(180);
    expect(refreshMinutes("60")).toBe(60);
    expect(refreshMinutes("1")).toBe(180);
    expect(refreshMinutes("abc")).toBe(180);
  });
});
