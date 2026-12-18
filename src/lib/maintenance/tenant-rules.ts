import { randomBytes } from "node:crypto";

/**
 * Plain rules for the tenant's link, kept apart from the database code so
 * they can be tested on their own.
 */

/** Reports allowed from one network address in an hour. */
export const IP_LIMIT_PER_HOUR = 5;
/** Reports allowed on one unit in a day. */
export const UNIT_LIMIT_PER_DAY = 10;

/** A mobile or landline number: digits, optional leading +, spaces or dashes. */
export const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{7,18}[0-9]$/;

/** 24 random bytes, 32 URL-safe characters. */
export function newToken() {
  return randomBytes(24).toString("base64url");
}

/** The shape every real token has; anything else is refused before a lookup. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

const ipHits = new Map<string, number[]>();

/** Counts a report from one address; true when it is over the hourly limit. */
export function overIpLimit(ip: string, now = Date.now()) {
  const hourAgo = now - 60 * 60 * 1000;
  const recent = (ipHits.get(ip) ?? []).filter((t) => t > hourAgo);
  if (recent.length >= IP_LIMIT_PER_HOUR) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  // Keep the map small: drop addresses with nothing in the last hour.
  if (ipHits.size > 5000) {
    for (const [key, times] of ipHits) {
      if (!times.some((t) => t > hourAgo)) ipHits.delete(key);
    }
  }
  return false;
}
