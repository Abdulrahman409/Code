/**
 * Calendar links for short-term units (after-pilot item 14, route 3).
 *
 * A booking app gives a host one calendar link per listing. The manager
 * pastes it against the unit; the platform downloads it every few hours and
 * keeps the nights the app shows as taken. Dates only: no guest, no money.
 * Income and the official occupancy figure still come from statements.
 */

import { z } from "zod";
import { AccessDeniedError, InputError } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import {
  daysBetween,
  fromDbDate,
  toDbDate,
  todayInRiyadh,
  type DateText,
} from "@/lib/leases/dates";
import { CalendarFetchError, type CalendarFetcher } from "./fetch";
import { calendarHost, checkCalendarUrl } from "./hosts";
import { CalendarFormatError, readCalendar, type BlockKind } from "./ical";

/** The most links one unit may hold: one per app is the normal case. */
export const MAX_LINKS_PER_UNIT = 8;
/** The most links refreshed when a page is opened; the rest wait for the next opening. */
const MAX_REFRESH_PER_VISIT = 12;

export const calendarLinkSchema = z.object({
  unitId: z.string().min(1),
  url: z.string().trim().min(1).max(2000),
});
export type CalendarLinkInput = z.infer<typeof calendarLinkSchema>;

/** Minutes between downloads of the same link (CALENDAR_REFRESH_MINUTES, 180 unless set). */
export function refreshMinutes(env: string | undefined = process.env.CALENDAR_REFRESH_MINUTES) {
  const n = Number(env);
  return Number.isFinite(n) && n >= 15 ? Math.floor(n) : 180;
}

export async function addCalendarLink(
  db: ScopedDb,
  user: { userId: string; organizationId: string },
  input: CalendarLinkInput,
) {
  const unit = await db.unit.findFirst({
    where: { id: input.unitId },
    select: { id: true, assetId: true },
  });
  if (!unit) throw new AccessDeniedError("Unit not found or not permitted");
  const open = await db.shortTermPeriod.findFirst({
    where: { unitId: unit.id, endDate: null },
    select: { id: true },
  });
  if (!open) throw new InputError({ url: "calendarNotShortTerm" });

  const checked = checkCalendarUrl(input.url);
  if ("problem" in checked) {
    throw new InputError({
      url: checked.problem === "host" ? "calendarHost" : "calendarFormat",
    });
  }
  const url = checked.url.toString();
  const existing = await db.calendarLink.findMany({
    where: { unitId: unit.id },
    select: { url: true },
  });
  if (existing.some((l) => l.url === url)) throw new InputError({ url: "calendarDuplicate" });
  if (existing.length >= MAX_LINKS_PER_UNIT) throw new InputError({ url: "calendarTooMany" });

  const link = await db.calendarLink.create({
    data: {
      organizationId: user.organizationId,
      assetId: unit.assetId,
      unitId: unit.id,
      host: calendarHost(checked.url),
      url,
      createdById: user.userId,
    },
    select: { id: true },
  });
  return { id: link.id, assetId: unit.assetId, unitId: unit.id };
}

/** Removes a link and the nights read from it. */
export async function removeCalendarLink(db: ScopedDb, linkId: string) {
  const link = await db.calendarLink.findFirst({
    where: { id: linkId },
    select: { id: true, assetId: true },
  });
  if (!link) throw new AccessDeniedError("Calendar link not found or not permitted");
  await db.calendarBlock.deleteMany({ where: { linkId: link.id } });
  await db.calendarLink.delete({ where: { id: link.id } });
  return { assetId: link.assetId };
}

export type RefreshOutcome = "ok" | "busy" | "format" | CalendarFetchError["reason"];

/**
 * Downloads one link and replaces its current and coming nights. Nights that
 * have already ended are kept as they were last read: apps drop them from
 * the file after a while.
 */
export async function refreshCalendarLink(
  db: ScopedDb,
  linkId: string,
  fetcher: CalendarFetcher,
  now = new Date(),
): Promise<RefreshOutcome> {
  const link = await db.calendarLink.findFirst({
    where: { id: linkId },
    select: {
      id: true,
      organizationId: true,
      url: true,
      assetId: true,
      unitId: true,
      lastTriedAt: true,
    },
  });
  if (!link) throw new AccessDeniedError("Calendar link not found or not permitted");

  // Two people opening the page at once: only the first download goes ahead.
  const claim = await db.calendarLink.updateMany({
    where: { id: link.id, lastTriedAt: link.lastTriedAt },
    data: { lastTriedAt: now },
  });
  if (claim.count === 0) return "busy";

  let outcome: RefreshOutcome = "ok";
  try {
    const blocks = readCalendar(await fetcher(link.url));
    const today = todayInRiyadh(now);
    const coming = blocks.filter((b) => b.end > today);
    await db.calendarBlock.deleteMany({
      where: { linkId: link.id, endDate: { gt: toDbDate(today) } },
    });
    if (coming.length > 0) {
      await db.calendarBlock.createMany({
        data: coming.map((b) => ({
          organizationId: link.organizationId,
          assetId: link.assetId,
          unitId: link.unitId,
          linkId: link.id,
          uid: b.uid,
          startDate: toDbDate(b.start),
          endDate: toDbDate(b.end),
          kind: b.kind,
        })),
      });
    }
  } catch (err) {
    if (err instanceof CalendarFetchError) outcome = err.reason;
    else if (err instanceof CalendarFormatError) outcome = "format";
    else throw err;
  }
  await db.calendarLink.updateMany({
    where: { id: link.id },
    data: outcome === "ok" ? { lastFetchedAt: now, lastProblem: null } : { lastProblem: outcome },
  });
  return outcome;
}

/** Refreshes the links not tried within the refresh interval. Returns how many were tried. */
export async function refreshStaleLinks(
  db: ScopedDb,
  fetcher: CalendarFetcher,
  now = new Date(),
): Promise<number> {
  const before = new Date(now.getTime() - refreshMinutes() * 60_000);
  const stale = await db.calendarLink.findMany({
    where: { OR: [{ lastTriedAt: null }, { lastTriedAt: { lt: before } }] },
    orderBy: { lastTriedAt: { sort: "asc", nulls: "first" } },
    take: MAX_REFRESH_PER_VISIT,
    select: { id: true },
  });
  await Promise.all(stale.map((l) => refreshCalendarLink(db, l.id, fetcher, now)));
  return stale.length;
}

export type Night = {
  unitId: string;
  linkId: string;
  host: string;
  start: DateText;
  end: DateText;
  kind: BlockKind;
};

/** The link's address with its secret part hidden: enough to tell two links apart. */
export function maskedLink(url: string): string {
  try {
    const u = new URL(url);
    const tail = u.pathname.split("/").filter(Boolean).pop() ?? "";
    return `${u.hostname}/…${tail.slice(-6)}`;
  } catch {
    return "…";
  }
}

/** Current and coming nights from the apps' calendars, soonest first. */
export async function comingNights(
  db: ScopedDb,
  today: DateText,
  unitIds?: string[],
): Promise<Night[]> {
  const rows = await db.calendarBlock.findMany({
    where: { endDate: { gt: toDbDate(today) }, ...(unitIds ? { unitId: { in: unitIds } } : {}) },
    orderBy: [{ startDate: "asc" }, { id: "asc" }],
    select: { unitId: true, linkId: true, startDate: true, endDate: true, kind: true },
  });
  const links = await db.calendarLink.findMany({ select: { id: true, host: true } });
  const hosts = new Map(links.map((l) => [l.id, l.host]));
  return rows.map((r) => ({
    unitId: r.unitId,
    linkId: r.linkId,
    host: hosts.get(r.linkId) ?? "",
    start: fromDbDate(r.startDate),
    end: fromDbDate(r.endDate),
    kind: r.kind as BlockKind,
  }));
}

export type Clash = { unitId: string; start: DateText; end: DateText; hosts: [string, string] };

/**
 * Nights two different links both show as a booking for the same unit: a
 * possible double booking. Days an app shows only as closed are left out,
 * because an app that copies another app's calendar shows its bookings that
 * way, and that is the calendars working as intended.
 */
export function findClashes(nights: Night[]): Clash[] {
  const reserved = nights.filter((n) => n.kind === "RESERVED");
  const clashes: Clash[] = [];
  for (let i = 0; i < reserved.length; i++) {
    for (let j = i + 1; j < reserved.length; j++) {
      const a = reserved[i]!;
      const b = reserved[j]!;
      if (a.unitId !== b.unitId || a.linkId === b.linkId) continue;
      const start = a.start > b.start ? a.start : b.start;
      const end = a.end < b.end ? a.end : b.end;
      if (start < end) clashes.push({ unitId: a.unitId, start, end, hosts: [a.host, b.host] });
    }
  }
  return clashes;
}

/**
 * Nights of each unit that any app shows as taken (booked or closed), from
 * `from` up to but not including `to`. A night shown by two apps counts once.
 */
export function takenNights(nights: Night[], from: DateText, to: DateText): Map<string, number> {
  const days = new Map<string, Set<number>>();
  for (const n of nights) {
    const start = Math.max(0, daysBetween(from, n.start));
    const end = Math.min(daysBetween(from, to), daysBetween(from, n.end));
    if (end <= start) continue;
    const set = days.get(n.unitId) ?? new Set<number>();
    for (let d = start; d < end; d++) set.add(d);
    days.set(n.unitId, set);
  }
  return new Map([...days].map(([unitId, set]) => [unitId, set.size]));
}
