import { fromHalalas } from "./money";

/**
 * Display helpers for lease screens. Amounts stay whole halalas until the
 * last step, so nothing is rounded twice.
 */

/** "15,000.00 ريال" or "15,000.00 SAR", with Western digits in both languages. */
export function formatSar(halalas: number, locale: string): string {
  const [whole, cents] = fromHalalas(halalas).split(".");
  const negative = whole.startsWith("-");
  const grouped = new Intl.NumberFormat("en-US").format(BigInt(negative ? whole.slice(1) : whole));
  const amount = `${negative ? "-" : ""}${grouped}.${cents}`;
  return locale === "ar" ? `${amount} ريال` : `${amount} SAR`;
}

/** A yyyy-mm-dd date kept left-to-right inside Arabic text. */
export function isolateDate(date: string | null): string {
  return date ? `⁦${date}⁩` : "—";
}
