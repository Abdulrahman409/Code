import { fromHalalas } from "./money";

/**
 * Display helpers for lease screens. Amounts stay whole halalas until the
 * last step, so nothing is rounded twice.
 */

/** "15,000.00", for tables that name the currency in the header. */
export function formatAmount(halalas: number): string {
  const [whole, cents] = fromHalalas(halalas).split(".");
  const negative = whole.startsWith("-");
  const grouped = new Intl.NumberFormat("en-US").format(BigInt(negative ? whole.slice(1) : whole));
  return `${negative ? "-" : ""}${grouped}.${cents}`;
}

/** The currency symbol for each language (DESIGN-GUIDE.md: "145,000 ر.س", "SAR 145,000"). */
export function currencySymbol(locale: string): string {
  return locale === "ar" ? "ر.س" : "SAR";
}

/**
 * "15,000.00 ر.س" or "SAR 15,000.00", with Western digits in both languages.
 * Plain text, for sentences, attributes and exports; on screen, the Money
 * component shows the same text with a lighter symbol.
 */
export function formatSar(halalas: number, locale: string): string {
  const amount = formatAmount(halalas);
  return locale === "ar"
    ? `${amount} ${currencySymbol(locale)}`
    : `${currencySymbol(locale)} ${amount}`;
}

/** A yyyy-mm-dd date kept left-to-right inside Arabic text. */
export function isolateDate(date: string | null): string {
  return date ? `⁦${date}⁩` : "—";
}

/**
 * A day written out in full in the Gregorian and the Hijri (Umm al-Qura)
 * calendars, for headings: "الأربعاء 16 ديسمبر 2026" and "25 جمادى الآخرة 1448 هـ".
 */
export function longDates(date: string, locale: string): { gregorian: string; hijri: string } {
  const [y, m, d] = date.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d, 12));
  const base = locale === "ar" ? "ar-SA" : "en-GB";
  const gregorian = new Intl.DateTimeFormat(`${base}-u-ca-gregory-nu-latn`, {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(day);
  const hijri = new Intl.DateTimeFormat(`${base}-u-ca-islamic-umalqura-nu-latn`, {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(day);
  return { gregorian, hijri };
}

/** The hour of the day in Riyadh (0 to 23). */
export function riyadhHour(now = new Date()): number {
  return (
    Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", hour12: false })
        .format(now)
        .slice(0, 2),
    ) % 24
  );
}
