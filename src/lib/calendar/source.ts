import { addDays, todayInRiyadh } from "@/lib/leases/dates";
import { CalendarFetchError, fetchCalendar, type CalendarFetcher } from "./fetch";

/**
 * Where calendar files come from. Normally the booking app. With
 * CALENDAR_SOURCE=sample (the demo and the browser tests) nothing is
 * downloaded: an invented calendar is made from the link itself, so the
 * demo shows the feature without real listings.
 *
 * A sample link may say which stays to show: "?stays=2+3,10+2" is a booking
 * starting in 2 days for 3 nights and another in 10 days for 2 nights;
 * "?closed=20+4" is closed days. A link whose address contains "missing"
 * answers as a link the app no longer serves.
 */

function pairs(text: string | null): [number, number][] {
  return (text ?? "")
    .split(",")
    .map((p) => p.trim().split(/[+ ]/).map(Number) as [number, number])
    .filter(([a, b]) => Number.isInteger(a) && Number.isInteger(b) && b > 0 && b <= 60);
}

export function sampleCalendar(link: string, today = todayInRiyadh()): string {
  const url = new URL(link);
  if (url.pathname.includes("missing")) throw new CalendarFetchError("notFound");
  let stays = pairs(url.searchParams.get("stays"));
  const closed = pairs(url.searchParams.get("closed"));
  if (!url.searchParams.has("stays") && !url.searchParams.has("closed")) {
    // No instruction: a steady pattern that differs from link to link.
    const seed = [...link].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
    stays = [
      [-1 + (seed % 3), 3],
      [6 + (seed % 4), 2],
      [14 + (seed % 5), 4],
      [27 + (seed % 6), 3],
    ];
  }
  const day = (n: number) => addDays(today, n).replaceAll("-", "");
  const event = (kind: string, title: string, [from, nights]: [number, number], i: number) => [
    "BEGIN:VEVENT",
    `UID:sample-${kind}-${i}-${day(from)}`,
    `DTSTART;VALUE=DATE:${day(from)}`,
    `DTEND;VALUE=DATE:${day(from + nights)}`,
    `SUMMARY:${title}`,
    "END:VEVENT",
  ];
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    ...stays.flatMap((s, i) => event("stay", "Reserved", s, i)),
    ...closed.flatMap((s, i) => event("closed", "Not available", s, i)),
    "END:VCALENDAR",
  ].join("\r\n");
}

export function calendarFetcher(): CalendarFetcher {
  if (process.env.CALENDAR_SOURCE === "sample") return async (link) => sampleCalendar(link);
  return fetchCalendar;
}
