import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessDeniedError, InputError, type UserContext } from "@/lib/authz/types";
import { CalendarFetchError } from "@/lib/calendar/fetch";
import {
  addCalendarLink,
  comingNights,
  refreshCalendarLink,
  refreshStaleLinks,
  removeCalendarLink,
} from "@/lib/calendar/service";
import { rootDb } from "@/lib/db/client";
import { getCalendarDb, getScopedDb } from "@/lib/db/scoped";

/**
 * Calendar links against a real database with the seed (organizations A and
 * B). A stand-in replaces the download, so nothing leaves the machine.
 */

async function context(prefix: string, org: "a" | "b"): Promise<UserContext> {
  const u = await rootDb.user.findUniqueOrThrow({
    where: { email: `${prefix}.${org}@example.test` },
  });
  return {
    userId: u.id,
    organizationId: u.organizationId,
    role: u.role,
    ownerId: u.ownerId,
    agentId: u.agentId,
  };
}

const URL_1 = "https://www.airbnb.com/calendar/ical/900001.ics?s=invented";
const NOW = new Date("2027-01-06T09:00:00Z");

function file(events: [string, string, string, string][]) {
  return [
    "BEGIN:VCALENDAR",
    ...events.flatMap(([uid, start, end, title]) => [
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${title}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ].join("\r\n");
}

let managerA: UserContext;
let unitA: { id: string; assetId: string };
let plainUnitA: { id: string };
let unitB: { id: string; organizationId: string };
let periodId: string;
let otherOrg: string;

beforeAll(async () => {
  managerA = await context("manager", "a");
  const apartments = await rootDb.unit.findMany({
    where: { organizationId: managerA.organizationId, type: "APARTMENT" },
    orderBy: { code: "asc" },
    select: { id: true, assetId: true },
  });
  unitA = apartments[0]!;
  plainUnitA = apartments[1]!;
  unitB = await rootDb.unit.findFirstOrThrow({
    where: { organizationId: { not: managerA.organizationId } },
    select: { id: true, organizationId: true },
  });
  otherOrg = unitB.organizationId;
  const period = await rootDb.shortTermPeriod.create({
    data: {
      organizationId: managerA.organizationId,
      assetId: unitA.assetId,
      unitId: unitA.id,
      startDate: new Date("2027-01-01"),
      createdById: managerA.userId,
    },
  });
  periodId = period.id;
});

afterAll(async () => {
  await rootDb.calendarBlock.deleteMany();
  await rootDb.calendarLink.deleteMany();
  await rootDb.shortTermPeriod.deleteMany({ where: { id: periodId } });
  await rootDb.$disconnect();
});

describe("calendar links", () => {
  it("only a short-term unit in the user's own company takes a link, from a listed app", async () => {
    const db = getScopedDb(managerA);
    const add = (unitId: string, url: string) => addCalendarLink(db, managerA, { unitId, url });
    await expect(add(unitB.id, URL_1)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(add(plainUnitA.id, URL_1)).rejects.toMatchObject({
      fields: { url: "calendarNotShortTerm" },
    });
    await expect(add(unitA.id, "https://example.org/x.ics")).rejects.toMatchObject({
      fields: { url: "calendarHost" },
    });
    await expect(add(unitA.id, "http://www.airbnb.com/x.ics")).rejects.toBeInstanceOf(InputError);

    const link = await add(unitA.id, URL_1);
    await expect(add(unitA.id, URL_1)).rejects.toMatchObject({
      fields: { url: "calendarDuplicate" },
    });

    // The link is a secret: the audit log keeps it masked.
    const entry = await rootDb.auditLog.findFirstOrThrow({
      where: { entity: "CalendarLink", entityId: link.id, action: "CREATE" },
    });
    expect(JSON.stringify(entry.after)).not.toContain("invented");
    expect(JSON.stringify(entry.after)).not.toContain("900001");
  });

  it("a refresh keeps the dates only, replaces coming nights and keeps ended ones", async () => {
    const db = getScopedDb(managerA);
    const link = await rootDb.calendarLink.findFirstOrThrow({ where: { unitId: unitA.id } });

    const first = file([
      ["past", "20270102", "20270104", "Reserved"],
      ["now", "20270105", "20270108", "Reserved"],
      ["later", "20270120", "20270122", "Airbnb (Not available)"],
    ]);
    expect(await refreshCalendarLink(db, link.id, async () => first, NOW)).toBe("ok");
    // The file's ended stay is not taken in on the first read: it ended before today.
    expect((await comingNights(db, "2027-01-06")).map((n) => [n.start, n.end, n.kind])).toEqual([
      ["2027-01-05", "2027-01-08", "RESERVED"],
      ["2027-01-20", "2027-01-22", "CLOSED"],
    ]);

    // Ten days on: the app dropped the old stay and cancelled the closed days.
    const later = new Date("2027-01-16T09:00:00Z");
    const second = file([["new", "20270125", "20270127", "Reserved"]]);
    expect(await refreshCalendarLink(db, link.id, async () => second, later)).toBe("ok");
    const rows = await rootDb.calendarBlock.findMany({
      where: { linkId: link.id },
      orderBy: { startDate: "asc" },
    });
    expect(rows.map((r) => r.uid)).toEqual(["now", "new"]);
    expect(rows.every((r) => r.organizationId === managerA.organizationId)).toBe(true);

    const saved = await rootDb.calendarLink.findUniqueOrThrow({ where: { id: link.id } });
    expect(saved.lastFetchedAt).toEqual(later);
    expect(saved.lastProblem).toBeNull();
    // Nights are bulk copies: they are not written to the audit log.
    expect(await rootDb.auditLog.count({ where: { entity: "CalendarBlock" } })).toBe(0);
  });

  it("a failed download keeps the nights already read and records a short code", async () => {
    const db = getScopedDb(managerA);
    const link = await rootDb.calendarLink.findFirstOrThrow({ where: { unitId: unitA.id } });
    const before = await rootDb.calendarBlock.count({ where: { linkId: link.id } });
    const t1 = new Date("2027-01-17T09:00:00Z");
    const down = async () => {
      throw new CalendarFetchError("notFound");
    };
    expect(await refreshCalendarLink(db, link.id, down, t1)).toBe("notFound");
    const t2 = new Date("2027-01-17T10:00:00Z");
    expect(await refreshCalendarLink(db, link.id, async () => "<html>", t2)).toBe("format");
    expect(await rootDb.calendarBlock.count({ where: { linkId: link.id } })).toBe(before);
    const saved = await rootDb.calendarLink.findUniqueOrThrow({ where: { id: link.id } });
    expect(saved.lastProblem).toBe("format");
    expect(saved.lastTriedAt).toEqual(t2);
    expect(saved.lastFetchedAt).toEqual(new Date("2027-01-16T09:00:00Z"));
  });

  it("only links not tried within the interval are downloaded again", async () => {
    const db = getScopedDb(managerA);
    let calls = 0;
    const fetcher = async () => {
      calls++;
      return file([]);
    };
    expect(await refreshStaleLinks(db, fetcher, new Date("2027-01-17T11:00:00Z"))).toBe(0);
    expect(await refreshStaleLinks(db, fetcher, new Date("2027-01-17T14:00:00Z"))).toBe(1);
    expect(calls).toBe(1);
  });

  it("other roles and the other company cannot reach the link or its nights", async () => {
    const link = await rootDb.calendarLink.findFirstOrThrow({ where: { unitId: unitA.id } });
    await rootDb.calendarBlock.create({
      data: {
        organizationId: managerA.organizationId,
        assetId: unitA.assetId,
        unitId: unitA.id,
        linkId: link.id,
        uid: "seen",
        startDate: new Date("2027-03-01"),
        endDate: new Date("2027-03-03"),
        kind: "RESERVED",
      },
    });
    const managerB = getScopedDb(await context("manager", "b"));
    expect(await managerB.calendarLink.count()).toBe(0);
    expect(await managerB.calendarBlock.count()).toBe(0);
    await expect(
      refreshCalendarLink(managerB, link.id, async () => file([])),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(removeCalendarLink(managerB, link.id)).rejects.toBeInstanceOf(AccessDeniedError);

    // An agent sees only the links of the properties assigned to them.
    const agent = getScopedDb(await context("agent", "a"));
    const assigned = await agent.asset.count({ where: { id: unitA.assetId } });
    expect(await agent.calendarLink.count()).toBe(assigned);
  });

  it("the refresh client only records downloads and replaces nights, without audit entries", async () => {
    const job = getCalendarDb(managerA.organizationId);
    const link = await rootDb.calendarLink.findFirstOrThrow({ where: { unitId: unitA.id } });
    const audited = () => rootDb.auditLog.count({ where: { entity: "CalendarLink" } });
    const before = await audited();
    const at = new Date("2027-01-18T09:00:00Z");
    expect(await refreshCalendarLink(job, link.id, async () => file([]), at)).toBe("ok");
    expect(await audited()).toBe(before);

    await expect(job.calendarLink.delete({ where: { id: link.id } })).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    await expect(
      job.calendarLink.create({
        data: {
          organizationId: managerA.organizationId,
          assetId: unitA.assetId,
          unitId: unitA.id,
          host: "airbnb.com",
          url: "https://www.airbnb.com/other.ics",
          createdById: managerA.userId,
        },
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(
      job.unit.updateMany({ where: { id: unitA.id }, data: { code: "X" } }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    // Another company's refresh client cannot reach this link.
    await expect(
      refreshCalendarLink(getCalendarDb(otherOrg), link.id, async () => file([])),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("removing a link removes its nights", async () => {
    const db = getScopedDb(managerA);
    const link = await rootDb.calendarLink.findFirstOrThrow({ where: { unitId: unitA.id } });
    await removeCalendarLink(db, link.id);
    expect(await rootDb.calendarLink.count({ where: { id: link.id } })).toBe(0);
    expect(await rootDb.calendarBlock.count({ where: { linkId: link.id } })).toBe(0);
  });
});
