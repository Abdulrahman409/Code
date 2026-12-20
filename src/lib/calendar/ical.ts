/**
 * Reading a booking app's calendar file (iCalendar, the ".ics" link each app
 * gives a host for a listing). After-pilot item 14, route 3, decided
 * 20 December 2026.
 *
 * Pure, so it can be checked by hand in tests/unit/calendar.test.ts.
 *
 * - Only the dates are kept: the first night and the day the stay ends.
 * - An event's title and notes may hold a guest's name or phone digits. They
 *   are read once to tell a booking from days the host closed, and never
 *   returned or stored.
 * - The file cannot say for sure that closed days are a booking, so each
 *   block is "reserved" (the app says so), "closed" (the app says not
 *   available) or "unknown".
 */

import { addDays, type DateText } from "@/lib/leases/dates";

export type BlockKind = "RESERVED" | "CLOSED" | "UNKNOWN";

export type CalendarBlock = {
  /** The app's own id for the event, to tell blocks apart between reads. */
  uid: string;
  /** First night. */
  start: DateText;
  /** The day the stay ends: the last night is the day before. */
  end: DateText;
  kind: BlockKind;
};

export class CalendarFormatError extends Error {
  constructor() {
    super("Not a calendar file");
    this.name = "CalendarFormatError";
  }
}

/** Lines longer than 75 bytes are folded onto the next line with a leading space. */
function unfold(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
}

/** "DTSTART;VALUE=DATE:20270105" gives name DTSTART and value 20270105. */
function split(line: string): { name: string; value: string } | null {
  const colon = line.indexOf(":");
  if (colon < 1) return null;
  const name = line.slice(0, colon).split(";")[0]!.trim().toUpperCase();
  return { name, value: line.slice(colon + 1).trim() };
}

/** The date part of a date or date-time value, as written in the file. */
function dateOf(value: string): DateText | null {
  const m = /^(\d{4})(\d{2})(\d{2})(T\d{6}Z?)?$/.exec(value);
  if (!m) return null;
  const text = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== text ? null : text;
}

const CLOSED_WORDS = ["not available", "unavailable", "closed", "blocked", "غير متاح", "مغلق"];
const RESERVED_WORDS = ["reserved", "reservation", "booked", "booking", "محجوز", "حجز"];

function kindOf(title: string): BlockKind {
  const t = title.toLowerCase();
  if (CLOSED_WORDS.some((w) => t.includes(w))) return "CLOSED";
  if (RESERVED_WORDS.some((w) => t.includes(w))) return "RESERVED";
  return "UNKNOWN";
}

/** The most blocks read from one file; a listing's calendar holds far fewer. */
export const MAX_BLOCKS = 2000;

/**
 * The blocks in a calendar file, oldest first. Events with no usable dates
 * are left out; a cancelled event is left out; a file that is not a calendar
 * throws CalendarFormatError.
 */
export function readCalendar(text: string): CalendarBlock[] {
  const lines = unfold(text);
  if (!lines.some((l) => l.trim().toUpperCase() === "BEGIN:VCALENDAR")) {
    throw new CalendarFormatError();
  }
  const blocks: CalendarBlock[] = [];
  let event: Record<string, string> | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    const upper = line.toUpperCase();
    if (upper === "BEGIN:VEVENT") {
      event = {};
      continue;
    }
    if (upper === "END:VEVENT") {
      const block = event ? toBlock(event, blocks.length) : null;
      if (block) blocks.push(block);
      event = null;
      if (blocks.length >= MAX_BLOCKS) break;
      continue;
    }
    if (!event) continue;
    const part = split(line);
    if (part && !(part.name in event)) event[part.name] = part.value;
  }
  return blocks.sort((a, b) =>
    a.start === b.start ? a.uid.localeCompare(b.uid) : a.start < b.start ? -1 : 1,
  );
}

function toBlock(event: Record<string, string>, index: number): CalendarBlock | null {
  if ((event.STATUS ?? "").toUpperCase() === "CANCELLED") return null;
  const start = dateOf(event.DTSTART ?? "");
  if (!start) return null;
  // With no end the event is one night.
  let end = dateOf(event.DTEND ?? "") ?? addDays(start, 1);
  if (end <= start) end = addDays(start, 1);
  const uid = (event.UID ?? "").slice(0, 200) || `${start}/${end}/${index}`;
  return { uid, start, end, kind: kindOf(event.SUMMARY ?? "") };
}
