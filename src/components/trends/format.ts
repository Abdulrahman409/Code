/** Display helpers shared by the trends pages. Western digits in both languages. */

const base = (locale: string) => (locale === "ar" ? "ar-SA" : "en-GB");

/** "نوفمبر 2026" or "November 2026" for a month's first day. */
export function monthLong(month: string, locale: string): string {
  return new Intl.DateTimeFormat(`${base(locale)}-u-ca-gregory-nu-latn`, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month.slice(0, 7)}-15T12:00:00Z`));
}

/** "نوف" or "Nov", with the year added for January and the first month shown. */
export function monthShort(month: string, locale: string, withYear: boolean): string {
  return new Intl.DateTimeFormat(`${base(locale)}-u-ca-gregory-nu-latn`, {
    month: "short",
    ...(withYear ? { year: "2-digit" } : {}),
    timeZone: "UTC",
  }).format(new Date(`${month.slice(0, 7)}-15T12:00:00Z`));
}

/** "2026-11", the month part of an address. */
export const monthPath = (month: string) => month.slice(0, 7);

/** "75.0%", or a dash when there is nothing to divide by. */
export function percent(value: number | null, digits = 1): string {
  return value === null
    ? "—"
    : `${new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)}%`;
}

/** "1.2M" for chart scales, from halalas. */
export function compactSar(halalas: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(
    halalas / 100,
  );
}

/** "+2.5" or "-1.0" percentage points, or null when either side is missing. */
export function pointChange(now: number | null, before: number | null): string | null {
  if (now === null || before === null) return null;
  const d = now - before;
  const text = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.abs(d));
  return `${d > 0 ? "+" : d < 0 ? "-" : "±"}${text}`;
}
