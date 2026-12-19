import type { Browser } from "@playwright/test";
import ExcelJS from "exceljs";
import { email, expect, freshIp, one, pool, signIn, test, type RoleKey } from "../support/e2e";

/**
 * Co-owned properties, step 3: the white land fee on co-owned land. Until the
 * regulation's rule for co-owned land is confirmed, a co-owned plot shows
 * "co-ownership rule pending": no fee, left out of the owner's counted area
 * and every total, never 0 (decided 19 December 2026).
 *
 * A made-up approved plot of 6,000 m2 at SAR 1,500 in zone 1, held 5 of 8 by
 * a new lead owner and 3 of 8 by the seeded owner account. Whole, it would
 * pass the threshold on its own and carry a fee.
 */

test.describe.configure({ mode: "serial" });

const CODE = "A-E2E-SHL-1";
const ID = "e2e-shl-asset";
const LEAD = "e2e-shl-lead";
const LEAD_NAME = "مالك أرض مشتركة تجريبي";
const PENDING = "قاعدة الملكية المشتركة معلّقة";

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
  await pool.query(`DELETE FROM "LandDetails" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "AssetShare" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ID]);
  await pool.query(`DELETE FROM "Owner" WHERE id = $1`, [LEAD]);
}

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; owner: string }>(
    `SELECT "organizationId" AS org, "ownerId" AS owner FROM "user" WHERE email = $1`,
    [email("owner")],
  );
  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, $3, now())`,
    [LEAD, ref.org, LEAD_NAME],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "areaSqm", "shareTotal", "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'LAND', 6000, 8, 'APPROVED', now())`,
    [ID, ref.org, LEAD, CODE],
  );
  await pool.query(
    `INSERT INTO "LandDetails" ("assetId", "organizationId", "priorityCategory", "pricePerSqm")
     VALUES ($1, $2, 1, 1500)`,
    [ID, ref.org],
  );
  await pool.query(
    `INSERT INTO "AssetShare" ("organizationId", "assetId", "ownerId", parts, "updatedAt")
     VALUES ($1, $2, $3, 5, now()), ($1, $2, $4, 3, now())`,
    [ref.org, ID, LEAD, ref.owner],
  );
});

test.afterAll(cleanUp);

test("the manager sees the plot as pending, with no fee and outside every total", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await as(browser, baseURL!, "manager");
  await page.goto("/fees");
  const listed = page.locator(`[data-testid="fees-co-owned-plot"][data-code="${CODE}"]`);
  await expect(listed).toContainText(LEAD_NAME);
  await expect(listed.getByTestId("share-tag")).toHaveCount(0);

  const group = page.getByTestId(`fees-owner-${LEAD}`);
  await expect(group).toContainText("أرض مشتركة واحدة لم تُحتسب");
  await expect(group.getByTestId("fees-threshold")).toHaveText("دون الحد");
  const row = group.locator('[data-testid="fees-plot"]');
  await expect(row).toHaveAttribute("data-status", "coOwnedPending");
  await expect(row.getByTestId("fees-plot-fee")).toHaveText(PENDING);
  await expect(group.getByTestId("fees-owner-total")).toContainText("0.00");

  await page.goto(`/assets/${ID}`);
  await expect(page.getByTestId("asset-co-owned-pending")).toHaveText(PENDING);

  // The Excel file says the same, with no fee in the plot's row.
  const res = await page.request.get("/api/export/fees");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await res.body()) as unknown as ExcelJS.Buffer);
  const rows: ExcelJS.Row[] = [];
  book.worksheets[0].eachRow((r) => {
    if (r.getCell(3).value === CODE) rows.push(r);
  });
  expect(rows).toHaveLength(1);
  expect(rows[0].getCell(9).value).toBeNull();
  expect(rows[0].getCell(10).value).toBe(PENDING);
  await context.close();
});

test("a co-owner sees the plot as pending, with their share", async ({ browser, baseURL }) => {
  const { context, page } = await as(browser, baseURL!, "owner");
  await page.goto("/fees");
  const listed = page.locator(`[data-testid="fees-co-owned-plot"][data-code="${CODE}"]`);
  await expect(listed).toContainText(LEAD_NAME);
  await expect(listed.getByTestId("share-tag")).toHaveText("حصتك: 3 من 8");
  // The lead owner's own group stays out of the co-owner's view.
  await expect(page.getByTestId(`fees-owner-${LEAD}`)).toHaveCount(0);

  await page.goto(`/assets/${ID}`);
  await expect(page.getByTestId("asset-co-owned-pending")).toHaveText(PENDING);

  const res = await page.request.get("/api/export/fees");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await res.body()) as unknown as ExcelJS.Buffer);
  const rows: ExcelJS.Row[] = [];
  book.worksheets[0].eachRow((r) => {
    if (r.getCell(3).value === CODE) rows.push(r);
  });
  expect(rows).toHaveLength(1);
  expect(rows[0].getCell(1).value).toBe(LEAD_NAME);
  expect(rows[0].getCell(10).value).toBe(PENDING);
  await context.close();
});
