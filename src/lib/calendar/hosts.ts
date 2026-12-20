/**
 * Which addresses a calendar link may point to (after-pilot item 14).
 *
 * The server fetches the link itself, so a link must never be able to make
 * it call anything but a booking app: only https, only the apps listed in
 * CALENDAR_ALLOWED_HOSTS (and their sub-domains), no user name, no port.
 */

export const DEFAULT_CALENDAR_HOSTS = [
  "airbnb.com",
  "booking.com",
  "gathern.co",
  "agoda.com",
  "expedia.com",
  "vrbo.com",
  "almosafer.com",
];

export function allowedCalendarHosts(env: string | undefined = process.env.CALENDAR_ALLOWED_HOSTS) {
  const listed = (env ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return listed.length ? listed : DEFAULT_CALENDAR_HOSTS;
}

export type LinkProblem = "format" | "https" | "host";

/** The link as it will be fetched, or why it is refused. */
export function checkCalendarUrl(
  text: string,
  hosts: string[] = allowedCalendarHosts(),
): { url: URL } | { problem: LinkProblem } {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return { problem: "format" };
  }
  if (url.protocol !== "https:") return { problem: "https" };
  if (url.username || url.password || url.port) return { problem: "format" };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const ok = hosts.some((h) => host === h || host.endsWith(`.${h}`));
  return ok ? { url } : { problem: "host" };
}

/** The app's name for a link, from its address: "airbnb.com". */
export function calendarHost(url: URL, hosts: string[] = allowedCalendarHosts()): string {
  const host = url.hostname.toLowerCase();
  return hosts.find((h) => host === h || host.endsWith(`.${h}`)) ?? host;
}
