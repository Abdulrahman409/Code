import type { ReportKey } from "./keys";

/**
 * Printed report letterhead and footer (design gap D20). Pure helpers, kept
 * apart from the page code so they can be tested on their own.
 */

const RIYADH_MS = 3 * 60 * 60 * 1000;

const CODES: Record<ReportKey, string> = {
  dashboard: "DASH",
  scorecards: "SCORE",
  fees: "FEES",
  classification: "CLASS",
  leases: "LEASES",
  census: "CENSUS",
  "net-income": "NET",
  compare: "COMP",
  scenarios: "SCEN",
  "short-term": "STR",
};

/** Riyadh date and time as "2026-12-19 14:05". */
export function riyadhStamp(now: Date): string {
  return new Date(now.getTime() + RIYADH_MS).toISOString().slice(0, 16).replace("T", " ");
}

/**
 * The reference printed on a report: its code and the Riyadh time the page
 * was opened, e.g. "RPT-LEASES-20261219-1405". Not stored and not counted
 * (decided 19 December 2026); it tells two printouts apart.
 */
export function reportReference(report: ReportKey, now: Date): string {
  const [date, time] = riyadhStamp(now).split(" ");
  return `RPT-${CODES[report]}-${date.replaceAll("-", "")}-${time.replace(":", "")}`;
}

/**
 * A value made safe to sit inside a CSS string ("..."): quotes and
 * backslashes escaped, line breaks flattened, and "<" written as a CSS escape
 * so a name can never close the <style> element it sits in.
 */
export function cssString(value: string): string {
  const safe = value
    .replace(/[\\"]/g, (c) => `\\${c}`)
    .replace(/[\r\n\f]+/g, " ")
    .replace(/</g, "\\3c ");
  return `"${safe}"`;
}

/** The small platform mark for the page footer: the building icon, 6 mm. */
const MARK =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="6mm" height="6mm" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21V5l8-2v18M12 8l8 2v11M3 21h18M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2"/></svg>',
  );

/**
 * The print rules for a report page: A4 with 16 mm margins, and a footer on
 * every page drawn in the page margin (so the browser numbers the pages):
 * who issued it and when on the start side, "page X of Y" in the middle and
 * the platform mark on the end side. The sides follow the page's language.
 */
export function footerCss(opts: {
  issued: string;
  pageWord: string;
  ofWord: string;
  rtl: boolean;
  fontFamily: string;
}): string {
  const start = opts.rtl ? "right" : "left";
  const end = opts.rtl ? "left" : "right";
  const box = `font-family: ${opts.fontFamily}; font-size: 7pt; color: #4a4a4a;`;
  return `@page {
  size: A4 portrait;
  margin: 16mm;
  @bottom-${start} { content: ${cssString(opts.issued)}; ${box} direction: ${opts.rtl ? "rtl" : "ltr"}; }
  @bottom-center { content: ${cssString(`${opts.pageWord} `)} counter(page) ${cssString(` ${opts.ofWord} `)} counter(pages); ${box} direction: ${opts.rtl ? "rtl" : "ltr"}; }
  @bottom-${end} { content: url("${MARK}"); }
}`;
}
