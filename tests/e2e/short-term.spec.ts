import type { Browser, Page } from "@playwright/test";
import {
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
 * After-pilot item 11 step 1: marking a unit short-term and ending it.
 *
 * A made-up building with a leased apartment (1), a vacant apartment (2) and
 * a shop (3). Only apartments and rest houses can be let by the night; no
 * lease may overlap a short-term period either way round; a period cannot end
 * before nights already booked. All test data is invented.
 */

test.describe.configure({ mode: "serial" });

const ID = "e2e-st-asset";
const U1 = "e2e-st-u1";
const U2 = "e2e-st-u2";
const U3 = "e2e-st-u3";
const unitPage = (u: string) => `/assets/${ID}/units/${u}`;

let org = "";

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
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Booking" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "ShortTermPeriod" WHERE "assetId" = $1`, [ID]);
  await pool.query(
    `DELETE FROM "Payment" WHERE "leaseId" IN (SELECT id FROM "Lease" WHERE "unitId" = ANY($1))`,
    [[U1, U2, U3]],
  );
  await pool.query(`DELETE FROM "Lease" WHERE "unitId" = ANY($1)`, [[U1, U2, U3]]);
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ID]);
}

const periods = (unitId: string) =>
  pool
    .query<{ start: string; end: string | null }>(
      `SELECT to_char("startDate", 'YYYY-MM-DD') AS start, to_char("endDate", 'YYYY-MM-DD') AS "end"
       FROM "ShortTermPeriod" WHERE "unitId" = $1 ORDER BY "startDate"`,
      [unitId],
    )
    .then((r) => r.rows);

/** Fills the date and saves; waits for the reply. */
async function submit(page: Page, date: string) {
  const form = page.getByTestId("short-term-form");
  await form.locator('input[name="date"]').fill(date);
  await form.getByTestId("short-term-save").click();
}

async function expectError(page: Page, text: string) {
  await expect(
    page.getByTestId("short-term-form").getByRole("alert").filter({ hasText: text }),
  ).toBeVisible();
}

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; owner: string }>(
    `SELECT "organizationId" AS org, "ownerId" AS owner FROM "user" WHERE email = $1`,
    [email("owner")],
  );
  org = ref.org;
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, name, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, 'A-E2E-ST-1', 'عمارة الشقق المفروشة', 'BUILDING', 'APPROVED', now())`,
    [ID, org, ref.owner],
  );
  await pool.query(`INSERT INTO "BuildingDetails" ("assetId", "organizationId") VALUES ($1, $2)`, [
    ID,
    org,
  ]);
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $4, $5, '1', 'APARTMENT', 'OCCUPIED', now()),
            ($2, $4, $5, '2', 'APARTMENT', 'VACANT', now()),
            ($3, $4, $5, '3', 'SHOP', 'VACANT', now())`,
    [U1, U2, U3, org, ID],
  );
  // Unit 1 is let from 1 January 2026 to 31 December 2026.
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate", "annualRent", "paymentFrequency", "updatedAt")
     VALUES ('e2e-st-lease', $1, $2, 'مستأجر تجريبي', '2026-01-01', '2026-12-31', 50000, 'ANNUAL', now())`,
    [org, U1],
  );
});

test.afterAll(cleanUp);

test("the manager marks an apartment short-term, ends it and starts it again", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto(unitPage(U2));
  const status = page.getByTestId("short-term-status");
  await expect(status).toHaveAttribute("data-open", "no");
  await expect(page.getByTestId("add-lease")).toBeVisible();

  await submit(page, "2026-12-01");
  await expect(status).toHaveAttribute("data-open", "yes");
  await expect(status).toContainText("2026-12-01");
  // A unit let by the night gets no lease.
  await expect(page.getByTestId("add-lease")).toHaveCount(0);

  // The end must come after the start.
  await submit(page, "2026-12-01");
  await expectError(page, "النهاية");
  await submit(page, "2027-02-01");
  await expect(status).toHaveAttribute("data-open", "no");
  await expect(page.getByTestId("short-term-period")).toHaveCount(1);
  await expect(page.getByTestId("short-term-period")).toContainText("2027-02-01");

  // A new period cannot reach back into the earlier one.
  await submit(page, "2027-01-15");
  await expectError(page, "تتداخل مع مدة تؤجَّر فيها الوحدة بالليلة");
  await submit(page, "2027-03-01");
  await expect(status).toHaveAttribute("data-open", "yes");

  // Nights already booked keep the period open until their check-out day.
  const manager = await userId(email("manager"));
  await pool.query(
    `INSERT INTO "Booking" (id, "organizationId", "assetId", "unitId", platform, reference, "checkIn", "checkOut", "grossAmount", commission, "createdById", "updatedAt")
     VALUES ('e2e-st-b1', $1, $2, $3, 'Gathern', 'E2E-ST-1', '2027-03-10', '2027-03-12', 900, 135, $4, now())`,
    [org, ID, U2, manager],
  );
  await submit(page, "2027-03-11");
  await expectError(page, "حجوزات مؤكدة");
  await submit(page, "2027-03-12");
  await expect(status).toHaveAttribute("data-open", "no");

  expect(await periods(U2)).toEqual([
    { start: "2026-12-01", end: "2027-02-01" },
    { start: "2027-03-01", end: "2027-03-12" },
  ]);
  const audited = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "AuditLog" WHERE entity = 'ShortTermPeriod' AND "userId" = $1
     AND "entityId" IN (SELECT id FROM "ShortTermPeriod" WHERE "unitId" = $2)`,
    [manager, U2],
  );
  expect(Number(audited.n)).toBeGreaterThanOrEqual(4);
});

test("a lease and a short-term period never share a day", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager");

  // Unit 1 is let to 31 December 2026.
  await page.goto(unitPage(U1));
  await submit(page, "2026-12-31");
  await expectError(page, "عقد إيجار");
  await submit(page, "2027-01-01");
  await expect(page.getByTestId("short-term-status")).toHaveAttribute("data-open", "yes");

  // Unit 2 was short-term from 1 December 2026 to 31 January 2027.
  await page.goto(`${unitPage(U2)}/leases/new`);
  const form = page.getByTestId("lease-form");
  await form.locator('input[name="tenantName"]').fill("مستأجر تجريبي آخر");
  await form.locator('input[name="startDate"]').fill("2027-01-31");
  await form.locator('input[name="endDate"]').fill("2027-02-27");
  await form.locator('input[name="annualRent"]').fill("40000");
  await form.locator('select[name="paymentFrequency"]').selectOption("ANNUAL");
  await form.getByTestId("lease-save").click();
  await expect(
    form.getByRole("alert").filter({ hasText: "تتداخل مع مدة تؤجَّر فيها الوحدة بالليلة" }),
  ).toBeVisible();
  // Starting the day after the period ends is fine.
  await form.locator('input[name="startDate"]').fill("2027-02-01");
  await form.getByTestId("lease-save").click();
  await page.waitForURL(/\/leases\/(?!new)/);
  const n = await one<{ n: string }>(`SELECT count(*) AS n FROM "Lease" WHERE "unitId" = $1`, [U2]);
  expect(Number(n.n)).toBe(1);
});

test("a shop has no short-term section and cannot be marked", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto(unitPage(U2));
  const fields = await formFields(page, '[data-testid="short-term-form"]');
  await page.goto(unitPage(U3));
  await expect(page.getByTestId("page-unit")).toBeVisible();
  await expect(page.getByTestId("short-term-section")).toHaveCount(0);
  await postAction(
    page.request,
    unitPage(U2),
    { ...fields, unitId: U3, change: "start", date: "2027-06-01" },
    baseURL!,
  );
  expect(await periods(U3)).toEqual([]);
});

test("owner and finance read the setting; others are refused", async ({ browser, baseURL }) => {
  for (const role of ["owner", "finance"] as const) {
    const page = await as(browser, baseURL!, role);
    await page.goto(unitPage(U1));
    await expect(page.getByTestId("short-term-status")).toHaveAttribute("data-open", "yes");
    await expect(page.getByTestId("short-term-form")).toHaveCount(0);
    await page.context().close();
  }

  const manager = await as(browser, baseURL!, "manager");
  await manager.goto(unitPage(U1));
  const end = await formFields(manager, '[data-testid="short-term-form"]');
  const fields: Record<string, string> = { ...end, date: "2027-05-01" };
  expect(fields.change).toBe("end");

  for (const role of ["owner", "finance", "agent", "reviewer", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:shortTerm");
    await postAction(page.request, unitPage(U1), fields, baseURL!);
    expect(await deniedCount(uid, "action:shortTerm")).toBe(before + 1);
    await page.context().close();
  }

  // Another company's manager cannot reach the unit.
  const other = await as(browser, baseURL!, "manager", "b");
  await postAction(other.request, unitPage(U1), fields, baseURL!);
  await postAction(
    other.request,
    unitPage(U1),
    { ...fields, unitId: U2, change: "start", date: "2027-09-01" },
    baseURL!,
  );
  expect(await periods(U1)).toEqual([{ start: "2027-01-01", end: null }]);
  expect((await periods(U2)).length).toBe(2);
});
