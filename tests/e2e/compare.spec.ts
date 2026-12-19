import type { Browser } from "@playwright/test";
import ExcelJS from "exceljs";
import { email, expect, freshIp, one, pool, signIn, test, type RoleKey } from "../support/e2e";

/**
 * After-pilot item 6 step 2: comparing properties and decline alerts.
 *
 * A made-up building, held 5 of 8 by a new lead owner and 3 of 8 by the
 * seeded owner account, with frozen rows put straight into the latest frozen
 * month and the three before it. Worked by hand with the starting thresholds:
 *   before, each month: 10,000 due and collected, 8 of 10 let, 2,000 arrears,
 *     120,000 net income over twelve months, worth 2,000,000
 *   latest: 8,000 collected (80%), 4,000 arrears, the rest the same
 *   collection: 100% -> 80%, 20 points down: alert
 *   arrears: 2,000 -> 4,000, 100% and 2,000 SAR more: alert
 *   occupancy and net income unchanged: no alert
 *   the co-owner's 3 of 8: arrears 1,500.00 now against 750.00, net income
 *     45,000.00; the rates and the 6% yield are the same for everyone
 */

test.describe.configure({ mode: "serial" });

const CODE = "A-E2E-CMP-1";
const ID = "e2e-cmp-asset";
const LEAD = "e2e-cmp-lead";

let org = "";
let coOwner = "";

async function as(browser: Browser, baseURL: string, role: RoleKey, o: "a" | "b" = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, o));
  return { context, page };
}

async function cleanUp() {
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "AssetShare" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ID]);
  await pool.query(`DELETE FROM "Owner" WHERE id = $1`, [LEAD]);
}

test.beforeAll(async ({ browser, baseURL }) => {
  await cleanUp();
  // Opening a page freezes the months that ended, so the latest four exist.
  const { context, page } = await as(browser, baseURL!, "manager");
  await page.goto("/trends");
  await expect(page.getByTestId("page-trends")).toBeVisible();
  await context.close();

  const ref = await one<{ org: string; owner: string }>(
    `SELECT "organizationId" AS org, "ownerId" AS owner FROM "user" WHERE email = $1`,
    [email("owner")],
  );
  org = ref.org;
  coOwner = ref.owner;
  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, 'مالك رئيسي للمقارنة', now())`,
    [LEAD, org],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "shareTotal", "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'BUILDING', 8, 'APPROVED', now())`,
    [ID, org, LEAD, CODE],
  );
  await pool.query(
    `INSERT INTO "AssetShare" ("organizationId", "assetId", "ownerId", parts, "updatedAt")
     VALUES ($1, $2, $3, 5, now()), ($1, $2, $4, 3, now())`,
    [org, ID, LEAD, coOwner],
  );
  const months = await pool.query<{ id: string; month: string }>(
    `SELECT id, to_char(month, 'YYYY-MM-DD') AS month FROM "SnapshotMonth"
      WHERE "organizationId" = $1 ORDER BY month DESC LIMIT 4`,
    [org],
  );
  expect(months.rows).toHaveLength(4);
  const holders = JSON.stringify([
    { ownerId: LEAD, parts: 5 },
    { ownerId: coOwner, parts: 3 },
  ]);
  for (const [i, m] of months.rows.entries()) {
    const latest = i === 0;
    await pool.query(
      `INSERT INTO "AssetMonth" (id, "organizationId", "snapshotMonthId", month, "assetId", "assetType",
         "ownerId", "rentDue", "rentCollected", "unitCount", "letUnitCount", "arrearsUpTo90",
         "arrearsUpTo365", "arrearsOver365", "whiteLandFee", "vacantFee", "incomeInMonth",
         "expensesInMonth", "netIncome12", "marketValue", "shareTotal", "shareHolders")
       VALUES ($1, $2, $3, $4::date, $5, 'BUILDING', $6, 10000, $7, 10, 8, $8, 0, 0, 0, 0, $7, 0,
         120000, 2000000, 8, $9::jsonb)`,
      [
        `e2e-cmp-${i}`,
        org,
        m.id,
        m.month,
        ID,
        LEAD,
        latest ? 8000 : 10000,
        latest ? 4000 : 2000,
        holders,
      ],
    );
  }
});

test.afterAll(cleanUp);

const alert = (page: import("@playwright/test").Page, figure: string) =>
  page.locator(`[data-testid="compare-alert"][data-code="${CODE}"][data-figure="${figure}"]`);

test("the manager sees the building against its type and its two decline alerts", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await as(browser, baseURL!, "manager");
  await page.goto("/compare");
  await expect(page.getByTestId("compare-month")).toBeVisible();

  await expect(alert(page, "collectionRate")).toHaveAttribute("data-latest", "80");
  await expect(alert(page, "collectionRate")).toHaveAttribute("data-average", "100");
  await expect(alert(page, "arrears")).toHaveAttribute("data-latest", "400000");
  await expect(alert(page, "arrears")).toHaveAttribute("data-average", "200000");
  await expect(alert(page, "occupancy")).toHaveCount(0);
  await expect(alert(page, "netIncome12")).toHaveCount(0);
  await expect(alert(page, "arrears").getByTestId("share-tag")).toHaveCount(0);

  const row = page.locator(`[data-testid="compare-row"][data-code="${CODE}"]`);
  await expect(row.locator('[data-figure="netIncome12"]')).toHaveAttribute(
    "data-value",
    "12000000",
  );
  await expect(row.locator('[data-figure="yieldOnValue"]')).toHaveAttribute("data-value", "6");
  await expect(row.locator('[data-figure="occupancy"]')).toHaveAttribute("data-value", "80");
  // The building sits in the buildings group, with that group's median row.
  const group = page.getByTestId("compare-group").filter({ has: row });
  await expect(group.getByTestId("compare-median")).toHaveCount(1);
  await expect(page.getByTestId("by-share-note")).toHaveCount(0);

  // The Excel file lists the same alerts.
  const res = await page.request.get("/api/export/compare");
  expect(res.status()).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await res.body()) as unknown as ExcelJS.Buffer);
  const sheet = book.worksheets[0];
  const lines: unknown[][] = [];
  sheet.eachRow((r) => {
    if (r.getCell(1).value === CODE) lines.push([r.getCell(3).value, r.getCell(4).value]);
  });
  expect(lines).toHaveLength(2);
  expect(lines).toContainEqual(["المتأخرات", 4000]);
  expect(lines).toContainEqual(["نسبة التحصيل", 0.8]);

  // The owner page carries a line that leads to the comparison.
  await page.goto("/dashboard");
  await expect(page.getByTestId("decline-count")).toContainText("تنبيهات التراجع");
  await page.getByTestId("decline-count").click();
  await expect(page.getByTestId("page-compare")).toBeVisible();
  await context.close();
});

test("finance sees the page read only; the co-owner sees their share", async ({
  browser,
  baseURL,
}) => {
  const fin = await as(browser, baseURL!, "finance");
  await fin.page.goto("/compare");
  await expect(alert(fin.page, "arrears")).toHaveAttribute("data-latest", "400000");
  await fin.context.close();

  const { context, page } = await as(browser, baseURL!, "owner");
  await page.goto("/compare");
  await expect(page.getByTestId("by-share-note")).toBeVisible();
  await expect(alert(page, "arrears")).toHaveAttribute("data-latest", "150000");
  await expect(alert(page, "arrears")).toHaveAttribute("data-average", "75000");
  await expect(alert(page, "arrears").getByTestId("share-tag")).toContainText("3 من 8");
  await expect(alert(page, "collectionRate")).toHaveAttribute("data-latest", "80");
  const row = page.locator(`[data-testid="compare-row"][data-code="${CODE}"]`);
  await expect(row.locator('[data-figure="netIncome12"]')).toHaveAttribute("data-value", "4500000");
  await expect(row.locator('[data-figure="yieldOnValue"]')).toHaveAttribute("data-value", "6");

  const res = await page.request.get("/api/export/compare");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await res.body()) as unknown as ExcelJS.Buffer);
  const arrears: unknown[] = [];
  book.worksheets[0].eachRow((r) => {
    if (r.getCell(1).value === CODE && r.getCell(3).value === "المتأخرات")
      arrears.push(r.getCell(4).value, r.getCell(5).value);
  });
  expect(arrears).toEqual([1500, 750]);

  await page.goto("/dashboard");
  await expect(page.getByTestId("decline-count")).toBeVisible();
  await context.close();
});

test("other roles and another company cannot see the comparison", async ({ browser, baseURL }) => {
  for (const role of ["agent", "reviewer", "admin"] as const) {
    const { context, page } = await as(browser, baseURL!, role);
    await page.goto("/compare");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    expect((await page.request.get("/api/export/compare")).status()).toBe(403);
    await context.close();
  }
  for (const role of ["manager", "owner"] as const) {
    const { context, page } = await as(browser, baseURL!, role, "b");
    await page.goto("/compare");
    await expect(page.getByTestId("page-compare")).toBeVisible();
    await expect(page.locator(`[data-code="${CODE}"]`)).toHaveCount(0);
    const res = await page.request.get("/api/export/compare");
    expect(res.status()).toBe(200);
    expect((await res.body()).includes(Buffer.from(CODE))).toBe(false);
    await context.close();
  }
});
