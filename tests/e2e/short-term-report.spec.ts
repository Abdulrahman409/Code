import type { Browser } from "@playwright/test";
import ExcelJS from "exceljs";
import {
  email,
  expect,
  freshIp,
  one,
  pool,
  signIn,
  test,
  userId,
  type RoleKey,
} from "../support/e2e";

/**
 * After-pilot item 11 step 3: the short-term rentals page and its Excel file.
 *
 * A made-up building with two apartments let by the night in November 2026.
 * Figures worked by hand (amounts in halalas):
 *
 * Unit 1, short-term from 1 November (30 nights available):
 *   AIR-1  3 to 8 November, 5 nights, 2,500.00, commission 375.00
 *   GAT-1  28 November to 3 December, 5 nights: 3 in November, 2 in December.
 *          1,000.00 and 100.00 split by nights: November 600.00 and 60.00.
 *   An expense of 300.00 on 10 November naming the unit.
 *   Booked 8, revenue 310000, commission 43500, expenses 30000, net 236500,
 *   occupancy 8/30 = 26.7%, average rate 310000/8 = 38750,
 *   revenue per available night 310000/30 = 10333.
 * Unit 2, short-term from 16 November (15 nights available):
 *   GAT-2  cancelled, 200.00 kept: no nights, 20000 in its check-in month.
 *   Net 20000, revenue per available night 20000/15 = 1333.
 * Total: available 45, booked 8, revenue 330000, commission 43500,
 *   expenses 30000, net 256500, occupancy 8/45 = 17.8%, average rate 41250,
 *   revenue per available night 7333.
 * Platforms: Airbnb 250000 (75.8%), Gathern 80000 (24.2%).
 */

test.describe.configure({ mode: "serial" });

const ASSET = "e2e-str-bld";
const UNITS = ["e2e-str-u1", "e2e-str-u2"];
const PAGE = "/short-term?month=2026-11";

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
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [ASSET]);
  await pool.query(`DELETE FROM "Booking" WHERE "assetId" = $1`, [ASSET]);
  await pool.query(`DELETE FROM "Expense" WHERE "assetId" = $1`, [ASSET]);
  await pool.query(`DELETE FROM "ShortTermPeriod" WHERE "assetId" = $1`, [ASSET]);
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = $1`, [ASSET]);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" = $1`, [ASSET]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ASSET]);
}

test.beforeAll(async () => {
  const ref = await one<{ org: string; owner: string }>(
    `SELECT "organizationId" AS org, "ownerId" AS owner FROM "user" WHERE email = $1`,
    [email("owner")],
  );
  await cleanUp();
  const manager = await userId(email("manager"));
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, name, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, 'A-E2E-STR-1', 'عمارة الشقق الفندقية', 'BUILDING', 'APPROVED', now())`,
    [ASSET, ref.org, ref.owner],
  );
  await pool.query(`INSERT INTO "BuildingDetails" ("assetId", "organizationId") VALUES ($1, $2)`, [
    ASSET,
    ref.org,
  ]);
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $3, $4, '1', 'APARTMENT', 'VACANT', now()),
            ($2, $3, $4, '2', 'APARTMENT', 'VACANT', now())`,
    [...UNITS, ref.org, ASSET],
  );
  await pool.query(
    `INSERT INTO "ShortTermPeriod" (id, "organizationId", "assetId", "unitId", "startDate", "createdById", "updatedAt")
     VALUES ('e2e-str-p1', $1, $2, $3, '2026-11-01', $5, now()),
            ('e2e-str-p2', $1, $2, $4, '2026-11-16', $5, now())`,
    [ref.org, ASSET, UNITS[0], UNITS[1], manager],
  );
  const booking = (
    id: string,
    unit: string,
    platform: string,
    ref_: string,
    checkIn: string,
    checkOut: string,
    gross: string,
    commission: string,
    status: string,
  ) =>
    pool.query(
      `INSERT INTO "Booking" (id, "organizationId", "assetId", "unitId", platform, reference,
         "checkIn", "checkOut", "grossAmount", commission, status, "createdById", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now())`,
      [
        id,
        ref.org,
        ASSET,
        unit,
        platform,
        ref_,
        checkIn,
        checkOut,
        gross,
        commission,
        status,
        manager,
      ],
    );
  await booking(
    "e2e-str-b1",
    UNITS[0],
    "Airbnb",
    "E2E-AIR-1",
    "2026-11-03",
    "2026-11-08",
    "2500",
    "375",
    "CONFIRMED",
  );
  await booking(
    "e2e-str-b2",
    UNITS[0],
    "Gathern",
    "E2E-GAT-1",
    "2026-11-28",
    "2026-12-03",
    "1000",
    "100",
    "CONFIRMED",
  );
  await booking(
    "e2e-str-b3",
    UNITS[1],
    "Gathern",
    "E2E-GAT-2",
    "2026-11-20",
    "2026-11-22",
    "200",
    "0",
    "CANCELLED",
  );
  await pool.query(
    `INSERT INTO "Expense" (id, "organizationId", "assetId", "unitId", type, amount, date, "createdById", "updatedAt")
     VALUES ('e2e-str-e1', $1, $2, $3, 'MAINTENANCE', 300, '2026-11-10', $4, now())`,
    [ref.org, ASSET, UNITS[0], manager],
  );
});

test.afterAll(cleanUp);

const row = (page: import("@playwright/test").Page, unit: string) =>
  page.locator(`[data-testid="st-unit-row"][data-property="A-E2E-STR-1"][data-unit="${unit}"]`);

for (const role of ["manager", "owner", "finance"] as const) {
  test(`${role} sees November by unit, platform and month`, async ({ browser, baseURL }) => {
    const page = await as(browser, baseURL!, role);
    await page.goto(PAGE);
    await expect(page.getByTestId("page-shortTerm")).toBeVisible();

    const u1 = row(page, "1");
    await expect(u1.getByTestId("st-available")).toHaveText("30");
    await expect(u1.getByTestId("st-booked")).toHaveText("8");
    await expect(u1.getByTestId("st-occupancy")).toHaveText("26.7%");
    await expect(u1.getByTestId("st-adr")).toHaveAttribute("data-value", "38750");
    await expect(u1.getByTestId("st-revpar")).toHaveAttribute("data-value", "10333");
    await expect(u1.getByTestId("st-gross")).toHaveAttribute("data-value", "310000");
    await expect(u1.getByTestId("st-commission")).toHaveAttribute("data-value", "43500");
    await expect(u1.getByTestId("st-expenses")).toHaveAttribute("data-value", "30000");
    await expect(u1.getByTestId("st-net")).toHaveAttribute("data-value", "236500");

    const u2 = row(page, "2");
    await expect(u2.getByTestId("st-available")).toHaveText("15");
    await expect(u2.getByTestId("st-booked")).toHaveText("0");
    await expect(u2.getByTestId("st-adr")).toHaveAttribute("data-value", "");
    await expect(u2.getByTestId("st-revpar")).toHaveAttribute("data-value", "1333");
    await expect(u2.getByTestId("st-net")).toHaveAttribute("data-value", "20000");

    // The demo data may have other short-term units, so the platform rows
    // and month rows are checked for this building through its unit rows.
    if ((await page.getByTestId("st-unit-row").count()) === 2) {
      const total = page.getByTestId("st-total-row");
      await expect(total.getByTestId("st-available")).toHaveText("45");
      await expect(total.getByTestId("st-occupancy")).toHaveText("17.8%");
      await expect(total.getByTestId("st-adr")).toHaveAttribute("data-value", "41250");
      await expect(total.getByTestId("st-revpar")).toHaveAttribute("data-value", "7333");
      await expect(total.getByTestId("st-net")).toHaveAttribute("data-value", "256500");
      const air = page.locator('[data-testid="st-platform-row"][data-platform="Airbnb"]');
      await expect(air.getByTestId("st-platform-gross")).toHaveAttribute("data-value", "250000");
      await expect(air.getByTestId("st-platform-share")).toHaveText("75.8%");
    }

    // December holds the two nights of GAT-1 that cross the month end.
    await expect(page.locator('[data-testid="st-month-row"][data-month="2026-11"]')).toBeVisible();
    await page.getByTestId("st-month").selectOption("2026-12");
    await page.getByTestId("st-month-apply").click();
    await expect(page).toHaveURL(/month=2026-12/);
    await expect(row(page, "1").getByTestId("st-booked")).toHaveText("2");
    await expect(row(page, "1").getByTestId("st-gross")).toHaveAttribute("data-value", "40000");
    await page.context().close();
  });
}

test("the Excel file has the same November figures", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager");
  const res = await page.request.get("/api/export/short-term?month=2026-11");
  expect(res.status()).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await res.body()) as never);
  const units = book.worksheets[0];
  let found: unknown[] | null = null;
  units.eachRow((r) => {
    const v = r.values as unknown[];
    if (v.includes("A-E2E-STR-1") && v.includes("1")) found = v.slice(1);
  });
  expect(found).not.toBeNull();
  // property, unit, available, booked, occupancy, ADR, RevPAR, revenue,
  // commission, net after commission, expenses, net income (riyals).
  expect(found!.slice(2)).toEqual([30, 8, 0.267, 387.5, 103.33, 3100, 435, 2665, 300, 2365]);
  await page.context().close();
});

test("other roles and other companies get nothing", async ({ browser, baseURL }) => {
  for (const role of ["agent", "reviewer", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    await page.goto(PAGE);
    await expect(page.getByTestId("access-denied")).toBeVisible();
    expect((await page.request.get("/api/export/short-term?month=2026-11")).status()).toBe(403);
    await page.context().close();
  }
  for (const role of ["manager", "owner", "finance"] as const) {
    const page = await as(browser, baseURL!, role, "b");
    await page.goto(PAGE);
    await expect(page.getByTestId("page-shortTerm")).toBeVisible();
    await expect(page.locator('[data-property="A-E2E-STR-1"]')).toHaveCount(0);
    const res = await page.request.get("/api/export/short-term?month=2026-11");
    if (res.status() === 200) {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load((await res.body()) as never);
      for (const sheet of book.worksheets) {
        sheet.eachRow((r) => expect((r.values as unknown[]).includes("A-E2E-STR-1")).toBe(false));
      }
    }
    await page.context().close();
  }
});
