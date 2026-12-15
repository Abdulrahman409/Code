/**
 * Calendar dates as plain "yyyy-mm-dd" text, with no time or time zone.
 * Lease dates are whole days, so keeping them as text avoids a date shifting
 * by one day when it passes through a time zone.
 */

export type DateText = string;

const DAY = 86_400_000;

export function parseDate(text: DateText): number {
  const [y, m, d] = text.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function formatDate(ms: number): DateText {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(text: DateText, days: number): DateText {
  return formatDate(parseDate(text) + days * DAY);
}

/** Days from a to b (b - a). */
export function daysBetween(a: DateText, b: DateText): number {
  return Math.round((parseDate(b) - parseDate(a)) / DAY);
}

/**
 * The same day of the month, `months` later. When that month is shorter
 * (31 January + 1 month), the last day of the month is used (28 or 29 February).
 */
export function addMonths(text: DateText, months: number): DateText {
  const [y, m, d] = text.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return formatDate(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, lastDay)));
}

/** Today's date in Riyadh, where the portfolio is. */
export function todayInRiyadh(now = new Date()): DateText {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** A stored @db.Date value (midnight UTC) as text. */
export function fromDbDate(value: Date): DateText {
  return formatDate(value.getTime());
}

/** Text to a value for a @db.Date column. */
export function toDbDate(text: DateText): Date {
  return new Date(parseDate(text));
}
