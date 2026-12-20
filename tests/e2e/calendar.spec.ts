import type { Browser, Page } from "@playwright/test";
import {
  clickNav,
  deniedCount,
  email,
  expect,
  formFields,
  freshIp,
  one,
  pool,
  postAction,
  signIn,
  test,
  userId,
  type RoleKey,
} from "../support/e2e";

/**
 * After-pilot item 14: booking apps' calendar links for short-term units.
 *
 * A made-up building with two apartments let by the night and one that is
 * not. The test server never downloads a link (CALENDAR_SOURCE=sample): the
 * calendar is made from the link itself, "?stays=2+3" being a booking that
 * starts in 2 days for 3 nights. All links and data are invented.
 */

test.describe.configure({ mode: "serial" });

const ID = "e2e-cal-asset";
const U1 = "e2e-cal-u1";
const U2 = "e2e-cal-u2";
const U3 = "e2e-cal-u3";
const PAGE = "/short-term/calendar";
const UNIT_1 = "A-E2E-CAL-1 / 1";
const AIRBNB = "https://www.airbnb.com/calendar/ical/770011.ics?s=privatepart&stays=2+3";
const BOOKING = "https://admin.booking.com/hotel/ical.html?t=privatepart&stays=3+4&closed=20+2";
const MISSING = "https://www.agoda.com/ical/missing-770022.ics";

async function as(browser: Browser, baseURL: string, role: RoleKey, o: "a" | "b" = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, o));
  return page;
}

async function cleanUp() {
  await pool.query(`DELETE FROM "CalendarBlock" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "CalendarLink" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "ShortTermPeriod" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ID]);
}

const links = () =>
  pool
    .query<{ id: string; unitId: string; host: string; lastProblem: string | null }>(
      `SELECT id, "unitId", host, "lastProblem" FROM "CalendarLink" WHERE "assetId" = $1 ORDER BY "createdAt"`,
      [ID],
    )
    .then((r) => r.rows);

async function add(page: Page, unitId: string, url: string) {
  const form = page.getByTestId("calendar-link-form");
  await form.locator('select[name="unitId"]').selectOption(unitId);
  await form.locator('input[name="url"]').fill(url);
  await form.getByTestId("calendar-link-save").click();
}

const rowsOf = (page: Page, testId: string) =>
  page.locator(`[data-testid="${testId}"][data-unit="${UNIT_1}"]`);

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; owner: string }>(
    `SELECT "organizationId" AS org, "ownerId" AS owner FROM "user" WHERE email = $1`,
    [email("owner")],
  );
  const manager = await userId(email("manager"));
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, name, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, 'A-E2E-CAL-1', 'عمارة التقاويم', 'BUILDING', 'APPROVED', now())`,
    [ID, ref.org, ref.owner],
  );
  await pool.query(`INSERT INTO "BuildingDetails" ("assetId", "organizationId") VALUES ($1, $2)`, [
    ID,
    ref.org,
  ]);
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $4, $5, '1', 'APARTMENT', 'VACANT', now()),
            ($2, $4, $5, '2', 'APARTMENT', 'VACANT', now()),
            ($3, $4, $5, '3', 'APARTMENT', 'VACANT', now())`,
    [U1, U2, U3, ref.org, ID],
  );
  await pool.query(
    `INSERT INTO "ShortTermPeriod" (id, "organizationId", "assetId", "unitId", "startDate", "createdById", "updatedAt")
     VALUES ('e2e-cal-p1', $1, $2, $3, '2026-01-01', $5, now()),
            ('e2e-cal-p2', $1, $2, $4, '2026-01-01', $5, now())`,
    [ref.org, ID, U1, U2, manager],
  );
});

test.afterAll(cleanUp);

test("the manager adds links, sees the nights and a possible double booking", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/dashboard");
  await clickNav(page, "calendar");
  await expect(page.getByTestId("page-calendar")).toBeVisible();

  // Only units let by the night are offered.
  const options = page.locator('[data-testid="calendar-link-form"] select[name="unitId"] option');
  await expect(options.filter({ hasText: "A-E2E-CAL-1 / 1" })).toHaveCount(1);
  await expect(options.filter({ hasText: "A-E2E-CAL-1 / 3" })).toHaveCount(0);

  // A link that is not from a listed app, or not https, is refused.
  const alert = page.getByTestId("calendar-link-form").getByRole("alert");
  await add(page, U1, "https://example.org/calendar.ics");
  await expect(alert.filter({ hasText: "القائمة المسموح بها" })).toBeVisible();
  await add(page, U1, "http://www.airbnb.com/calendar/ical/1.ics");
  await expect(alert.filter({ hasText: "https://" })).toBeVisible();
  expect(await links()).toEqual([]);

  // The first app: a booking in 2 days for 3 nights.
  await add(page, U1, AIRBNB);
  const linkRows = rowsOf(page, "calendar-link-row");
  await expect(linkRows).toHaveCount(1);
  await expect(linkRows.getByTestId("calendar-link-state")).toHaveAttribute("data-problem", "");
  const nights = rowsOf(page, "calendar-night-row");
  await expect(nights).toHaveCount(1);
  await expect(nights).toHaveAttribute("data-nights", "3");
  await expect(nights).toHaveAttribute("data-kind", "RESERVED");
  await expect(rowsOf(page, "calendar-clash-row")).toHaveCount(0);
  // The link's private part is not shown.
  await expect(page.getByTestId("page-calendar")).not.toContainText("privatepart");

  // The same link twice is refused.
  await add(page, U1, AIRBNB);
  await expect(alert.filter({ hasText: "محفوظ للوحدة" })).toBeVisible();

  // A second app books days 3 to 6: days 3 and 4 are in both.
  await add(page, U1, BOOKING);
  await expect(linkRows).toHaveCount(2);
  await expect(nights).toHaveCount(3);
  await expect(nights.filter({ hasText: "مغلق" })).toHaveCount(1);
  const clash = rowsOf(page, "calendar-clash-row");
  await expect(clash).toHaveCount(1);
  await expect(clash).toContainText("airbnb.com + booking.com");
  await expect(clash.locator("td").last()).toHaveText("2");

  // A link the app no longer serves is kept, marked as not working, then removed.
  await add(page, U1, MISSING);
  await expect(linkRows).toHaveCount(3);
  const broken = linkRows.filter({ hasText: "agoda.com" });
  await expect(broken.getByTestId("calendar-link-state")).toHaveAttribute(
    "data-problem",
    "notFound",
  );
  page.once("dialog", (d) => d.accept());
  await broken.getByTestId("calendar-link-remove").click();
  await expect(linkRows).toHaveCount(2);

  const saved = await links();
  expect(saved.map((l) => [l.unitId, l.host, l.lastProblem])).toEqual([
    [U1, "airbnb.com", null],
    [U1, "booking.com", null],
  ]);
  // Adding and removing are in the audit log with the link masked; the nights are not audited.
  const audit = await pool.query<{ action: string; body: string }>(
    `SELECT action, coalesce(before::text, '') || coalesce(after::text, '') AS body
     FROM "AuditLog" WHERE entity = 'CalendarLink' AND "userId" = $1`,
    [await userId(email("manager"))],
  );
  expect(audit.rows.filter((r) => r.action === "CREATE").length).toBeGreaterThanOrEqual(3);
  expect(audit.rows.filter((r) => r.action === "DELETE").length).toBeGreaterThanOrEqual(1);
  expect(audit.rows.some((r) => /privatepart|770011|770022/.test(r.body))).toBe(false);
  const blocks = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "AuditLog" WHERE entity = 'CalendarBlock'`,
  );
  expect(Number(blocks.n)).toBe(0);
});

test("owner and finance read the calendars; other roles and another company are refused", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["owner", "finance"] as const) {
    const page = await as(browser, baseURL!, role);
    await page.goto(PAGE);
    await expect(rowsOf(page, "calendar-night-row")).toHaveCount(3);
    await expect(rowsOf(page, "calendar-clash-row")).toHaveCount(1);
    await expect(page.getByTestId("calendar-link-form")).toHaveCount(0);
    await expect(page.getByTestId("calendar-link-masked")).toHaveCount(0);
    await expect(page.getByTestId("calendar-link-remove")).toHaveCount(0);
    await page.context().close();
  }

  const manager = await as(browser, baseURL!, "manager");
  await manager.goto(PAGE);
  const row = rowsOf(manager, "calendar-link-row").first();
  const addFields = {
    ...(await formFields(manager, '[data-testid="calendar-link-form"]')),
    unitId: U2,
    url: "https://www.airbnb.com/calendar/ical/770033.ics?stays=1+1",
  };
  const removeFields = await formFields(
    manager,
    `[data-testid="calendar-link-row"][data-unit="${UNIT_1}"] [data-testid="calendar-remove-form"]`,
  );
  const refreshFields = await formFields(
    manager,
    `[data-testid="calendar-link-row"][data-unit="${UNIT_1}"] [data-testid="calendar-refresh-form"]`,
  );
  await expect(row).toBeVisible();
  // Both forms were read from the same row (the last link of the unit).
  const target = removeFields.linkId!;
  expect((await links()).map((l) => l.id)).toContain(target);
  expect(refreshFields.linkId).toBe(target);
  const tried = () =>
    one<{ at: string }>(`SELECT "lastTriedAt"::text AS at FROM "CalendarLink" WHERE id = $1`, [
      target,
    ]).then((r) => r.at);
  const triedBefore = await tried();

  for (const role of ["owner", "finance", "agent", "reviewer", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    if (role !== "owner" && role !== "finance") {
      const pageBefore = await deniedCount(uid, "page:calendar");
      await page.goto(PAGE);
      await expect(page.getByTestId("access-denied")).toBeVisible();
      await expect(page.getByTestId("page-calendar")).toHaveCount(0);
      expect(await deniedCount(uid, "page:calendar")).toBe(pageBefore + 1);
    }
    for (const [name, fields] of [
      ["calendarLinkAdd", addFields],
      ["calendarLinkRemove", removeFields],
      ["calendarLinkRefresh", refreshFields],
    ] as const) {
      const before = await deniedCount(uid, `action:${name}`);
      await postAction(page.request, PAGE, fields, baseURL!);
      expect(await deniedCount(uid, `action:${name}`)).toBe(before + 1);
    }
    await page.context().close();
  }

  // Another company's manager sees none of it and cannot add to, remove or refresh it.
  const other = await as(browser, baseURL!, "manager", "b");
  await other.goto(PAGE);
  await expect(other.getByTestId("page-calendar")).toBeVisible();
  await expect(rowsOf(other, "calendar-link-row")).toHaveCount(0);
  await expect(rowsOf(other, "calendar-night-row")).toHaveCount(0);
  await postAction(other.request, PAGE, addFields, baseURL!);
  await postAction(other.request, PAGE, removeFields, baseURL!);
  await postAction(other.request, PAGE, refreshFields, baseURL!);
  expect((await links()).map((l) => l.id)).toHaveLength(2);
  expect(await tried()).toBe(triedBefore);
});
