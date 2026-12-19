import type { Browser } from "@playwright/test";
import ExcelJS from "exceljs";
import { email, expect, freshIp, one, pool, signIn, test, type RoleKey } from "../support/e2e";

/**
 * Co-owned properties, step 2: money by share. A made-up approved building
 * with the hand-checked figures of tests/e2e/net-income.spec.ts, held 5 of 8
 * by a new lead owner and 3 of 8 by the seeded owner account (owner.a).
 *
 *   whole: collected 55,000.50, expenses 5,000.50, net 50,000.00
 *   owner.a, 3 of 8, halalas floored, the leftover halala to the larger share:
 *     collected 5,500,050 x 3/8 = 2,062,518.75 -> 20,625.18
 *     expenses    500,050 x 3/8 =   187,518.75 ->  1,875.18
 *     net 18,750.00; value 375,000.00 -> 5.00%; cost 300,000.00 -> 6.25%
 *
 * Done when: the co-owner sees their share with a note saying so, staff see
 * the property whole with no note, and the co-owner's Excel file says the
 * same as the screen.
 */

test.describe.configure({ mode: "serial" });

const CODE = "A-E2E-SHM-1";
const ID = "e2e-shm-asset";
const LEAD = "e2e-shm-lead";
const LEAD_NAME = "شريك رئيسي تجريبي";
const today = `(now() AT TIME ZONE 'Asia/Riyadh')::date`;

async function as(browser: Browser, baseURL: string, role: RoleKey) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role));
  return { context, page };
}

async function cleanUp() {
  await pool.query(`DELETE FROM "Expense" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Payment" WHERE "leaseId" = 'e2e-shm-lease'`);
  await pool.query(`DELETE FROM "Lease" WHERE id = 'e2e-shm-lease'`);
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "AssetShare" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ID]);
  await pool.query(`DELETE FROM "Owner" WHERE id = $1`, [LEAD]);
}

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; owner: string; manager: string }>(
    `SELECT "organizationId" AS org, "ownerId" AS owner,
       (SELECT id FROM "user" WHERE email = $2) AS manager
     FROM "user" WHERE email = $1`,
    [email("owner"), email("manager")],
  );
  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, $3, now())`,
    [LEAD, ref.org, LEAD_NAME],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "purchasePrice", "shareTotal", "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'BUILDING', 800000, 8, 'APPROVED', now())`,
    [ID, ref.org, LEAD, CODE],
  );
  await pool.query(
    `INSERT INTO "AssetShare" ("organizationId", "assetId", "ownerId", parts, "updatedAt")
     VALUES ($1, $2, $3, 5, now()), ($1, $2, $4, 3, now())`,
    [ref.org, ID, LEAD, ref.owner],
  );
  await pool.query(
    `INSERT INTO "BuildingDetails" ("assetId", "organizationId", "marketValue") VALUES ($1, $2, 1000000)`,
    [ID, ref.org],
  );
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ('e2e-shm-unit', $1, $2, 'U1', 'OFFICE', 'OCCUPIED', now())`,
    [ref.org, ID],
  );
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate", "annualRent", "paymentFrequency", "updatedAt")
     VALUES ('e2e-shm-lease', $1, 'e2e-shm-unit', 'مستأجر تجريبي', ${today} - interval '14 months', ${today} + interval '10 months', 120000, 'QUARTERLY', now())`,
    [ref.org],
  );
  const payments: [string, string, string][] = [
    ["e2e-shm-p1", "30000.00", "1 month"],
    ["e2e-shm-p2", "25000.50", "2 months"],
    ["e2e-shm-p3", "7000.00", "13 months"],
  ];
  for (const [pid, amount, ago] of payments) {
    await pool.query(
      `INSERT INTO "Payment" (id, "organizationId", "leaseId", "dueDate", "amountDue", "amountCollected", "collectionDate", "updatedAt")
       VALUES ($1, $2, 'e2e-shm-lease', ${today} - interval '${ago}', $3, $3, ${today} - interval '${ago}', now())`,
      [pid, ref.org, amount],
    );
  }
  const expenses: [string, string, string][] = [
    ["e2e-shm-e1", "4000.25", "10 days"],
    ["e2e-shm-e2", "1000.25", "6 months"],
  ];
  for (const [eid, amount, ago] of expenses) {
    await pool.query(
      `INSERT INTO "Expense" (id, "organizationId", "assetId", type, date, amount, "createdById", "updatedAt")
       VALUES ($1, $2, $3, 'MAINTENANCE', ${today} - interval '${ago}', $4, $5, now())`,
      [eid, ref.org, ID, amount, ref.manager],
    );
  }
});

test.afterAll(cleanUp);

/** "55,000.50 ر.س" -> 5500050 halalas. */
function halalas(text: string) {
  const negative = text.includes("-");
  const digits = text.replace("ر.س", "").replace(/[^\d.]/g, "");
  const value = Math.round(Number(digits) * 100);
  return negative ? -value : value;
}

const NOTE = "المبالغ في العقارات المشتركة محسوبة بحصتك فقط";

test("the co-owner sees their share of the money, with a note saying so", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await as(browser, baseURL!, "owner");
  await page.goto("/net-income");
  await expect(page.getByTestId("by-share-note")).toContainText(NOTE);
  const row = page.locator(`[data-testid="ni-row"][data-code="${CODE}"]`);
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId("share-tag")).toHaveText("حصتك: 3 من 8");
  await expect(row).toContainText(LEAD_NAME);
  expect(halalas(await row.getByTestId("ni-row-collected").innerText())).toBe(2_062_518);
  expect(halalas(await row.getByTestId("ni-row-expenses").innerText())).toBe(187_518);
  expect(halalas(await row.getByTestId("ni-row-net").innerText())).toBe(1_875_000);
  await expect(row.getByTestId("ni-row-yield-value")).toHaveText("5.00%");
  await expect(row.getByTestId("ni-row-yield-cost")).toHaveText("6.25%");

  // The owner's dashboard and overview say the same.
  await page.goto("/dashboard");
  await expect(page.getByTestId("by-share-note")).toBeVisible();
  await page.goto("/overview");
  await expect(page.getByTestId("by-share-note")).toBeVisible();

  // The Excel file carries the same split and the note.
  const res = await page.request.get("/api/export/net-income");
  expect(res.status()).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await res.body()) as unknown as ExcelJS.Buffer);
  const sheet = book.worksheets[0];
  let line: ExcelJS.Row | null = null;
  let noted = false;
  sheet.eachRow((r) => {
    if (r.getCell(1).value === CODE) line = r;
    if (String(r.getCell(1).value ?? "").includes(NOTE)) noted = true;
  });
  expect(noted).toBe(true);
  expect(line).not.toBeNull();
  const cell = (n: number) => Math.round(Number(line!.getCell(n).value) * 100);
  expect({ collected: cell(4), expenses: cell(5), net: cell(6) }).toEqual({
    collected: 2_062_518,
    expenses: 187_518,
    net: 1_875_000,
  });
  await context.close();
});

test("staff see the property whole, with no note", async ({ browser, baseURL }) => {
  for (const role of ["manager", "finance"] as const) {
    const { context, page } = await as(browser, baseURL!, role);
    await page.goto("/net-income");
    await expect(page.getByTestId("page-net-income")).toBeVisible();
    await expect(page.getByTestId("by-share-note")).toHaveCount(0);
    const row = page.locator(`[data-testid="ni-row"][data-code="${CODE}"]`);
    await expect(row.getByTestId("share-tag")).toHaveCount(0);
    expect(halalas(await row.getByTestId("ni-row-collected").innerText())).toBe(5_500_050);
    expect(halalas(await row.getByTestId("ni-row-expenses").innerText())).toBe(500_050);
    expect(halalas(await row.getByTestId("ni-row-net").innerText())).toBe(5_000_000);

    const res = await page.request.get("/api/export/net-income");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await res.body()) as unknown as ExcelJS.Buffer);
    let noted = false;
    book.worksheets[0].eachRow((r) => {
      if (String(r.getCell(1).value ?? "").includes(NOTE)) noted = true;
    });
    expect(noted).toBe(false);
    await context.close();
  }
});

test("another company sees nothing of the co-owned building", async ({ browser, baseURL }) => {
  for (const role of ["owner", "manager"] as const) {
    const context = await browser.newContext({
      baseURL,
      locale: "ar-SA",
      extraHTTPHeaders: { "x-forwarded-for": freshIp() },
    });
    const page = await context.newPage();
    await signIn(page, email(role, "b"));
    for (const path of ["/net-income", "/classification", "/fees"]) {
      await page.goto(path);
      await expect(page.getByTestId(`page-${path.slice(1)}`)).toBeVisible();
      await expect(page.locator(`[data-code="${CODE}"]`), `${role} ${path}`).toHaveCount(0);
      await expect(page.getByTestId("by-share-note")).toHaveCount(0);
    }
    await page.goto(`/assets/${ID}`);
    await expect(page.getByTestId("page-asset")).toHaveCount(0);
    const res = await page.request.get("/api/export/net-income");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await res.body()) as unknown as ExcelJS.Buffer);
    let found = false;
    book.worksheets[0].eachRow((r) => {
      if (r.getCell(1).value === CODE) found = true;
    });
    expect(found).toBe(false);
    await context.close();
  }
});
