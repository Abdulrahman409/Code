import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { checkCalendarUrl } from "./hosts";

/**
 * Fetching a calendar link from a booking app (after-pilot item 14). The
 * only call the platform makes to the outside for this feature: a plain
 * download of the link, sending nothing about the portfolio.
 */

export type FetchFailure = "refused" | "unreachable" | "tooLarge" | "notFound";

export class CalendarFetchError extends Error {
  constructor(public reason: FetchFailure) {
    super(`Calendar fetch failed (${reason})`);
    this.name = "CalendarFetchError";
  }
}

/** Anything that can download a calendar link. Tests use a stand-in. */
export type CalendarFetcher = (url: string) => Promise<string>;

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

/** Addresses inside the machine or the office network are never fetched. */
export function isPrivateAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) {
    const [a, b] = address.split(".").map(Number) as [number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (kind === 6) {
    const lower = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower)?.[1];
    if (mapped) return isPrivateAddress(mapped);
    return (
      lower === "::" ||
      lower === "::1" ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe8") ||
      lower.startsWith("fe9") ||
      lower.startsWith("fea") ||
      lower.startsWith("feb") ||
      lower.startsWith("ff")
    );
  }
  return true;
}

async function assertPublic(url: URL) {
  let addresses: { address: string }[];
  try {
    addresses = await lookup(url.hostname, { all: true });
  } catch {
    throw new CalendarFetchError("unreachable");
  }
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new CalendarFetchError("refused");
  }
}

/** Downloads a calendar link. Every hop is checked again against the allowed apps. */
export const fetchCalendar: CalendarFetcher = async (link) => {
  let current = link;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const checked = checkCalendarUrl(current);
    if ("problem" in checked) throw new CalendarFetchError("refused");
    await assertPublic(checked.url);
    let res: Response;
    try {
      res = await fetch(checked.url, {
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Accept: "text/calendar, text/plain;q=0.8" },
        cache: "no-store",
      });
    } catch {
      throw new CalendarFetchError("unreachable");
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) throw new CalendarFetchError("unreachable");
      current = new URL(next, checked.url).toString();
      continue;
    }
    if (res.status === 404 || res.status === 410) throw new CalendarFetchError("notFound");
    if (!res.ok || !res.body) throw new CalendarFetchError("unreachable");

    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw new CalendarFetchError("unreachable");
      });
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new CalendarFetchError("tooLarge");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  }
  throw new CalendarFetchError("unreachable");
};
