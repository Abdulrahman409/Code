import type { Browser } from "@playwright/test";
import {
  assetId,
  deniedCount,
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
 * Phase 7 step 2: white land fees. The manager sees each owner's plots and the
 * yearly fee at the rates in force today; roles without fee reports are
 * refused; another organization's land never shows. The rules themselves are
 * checked by hand in tests/unit/white-land.test.ts.
 *
 * The plot is set to known values here (other tests change it) and restored
 * afterwards: 6,200 m2 at SAR 1,500 in zone 2 at the seeded 7.5% gives
 * 6,200 x 1,500 x 7.5% = SAR 697,500.
 */

test.describe.configure({ mode: "serial" });

type Saved = {
  areaSqm: string | null;
  reviewStatus: string;
  priorityCategory: number | null;
  pricePerSqm: string | null;
};
let landA = "";
let landB = "";
let saved: Saved;

async function as(browser: Browser, baseURL: string, role: RoleKey, org: "a" | "b" = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org));
  return page;
}

test.beforeAll(async () => {
  landA = await assetId("A-LND-001");
  landB = await assetId("B-LND-001");
  saved = await one<Saved>(
    `SELECT a."areaSqm"::text AS "areaSqm", a."reviewStatus", l."priorityCategory", l."pricePerSqm"::text AS "pricePerSqm"
       FROM "Asset" a JOIN "LandDetails" l ON l."assetId" = a.id WHERE a.id = $1`,
    [landA],
  );
  await pool.query(
    `UPDATE "Asset" SET "areaSqm" = 6200, "reviewStatus" = 'APPROVED' WHERE id = $1`,
    [landA],
  );
  await pool.query(
    `UPDATE "LandDetails" SET "priorityCategory" = 2, "pricePerSqm" = 1500 WHERE "assetId" = $1`,
    [landA],
  );
});

test.afterAll(async () => {
  await pool.query(
    `UPDATE "Asset" SET "areaSqm" = $2, "reviewStatus" = $3::"ReviewStatus" WHERE id = $1`,
    [landA, saved.areaSqm, saved.reviewStatus],
  );
  await pool.query(
    `UPDATE "LandDetails" SET "priorityCategory" = $2, "pricePerSqm" = $3 WHERE "assetId" = $1`,
    [landA, saved.priorityCategory, saved.pricePerSqm],
  );
});

test("the manager sees the plot's yearly fee on the fees page and the asset page", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/fees");
  const row = page.locator('[data-testid="fees-plot"]', { hasText: "A-LND-001" });
  await expect(row).toHaveAttribute("data-status", "due");
  await expect(row.getByTestId("fees-plot-fee")).toContainText("697,500.00");
  // Organization B's land never shows here.
  await expect(page.locator('[data-testid="fees-plot"]', { hasText: "B-LND-001" })).toHaveCount(0);

  await page.goto(`/assets/${landA}`);
  await expect(page.getByTestId("white-land-fee")).toContainText("697,500.00");
  await page.context().close();
});

test("a plot sent back to review drops out of the fee and the owner total", async ({
  browser,
  baseURL,
}) => {
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'PENDING' WHERE id = $1`, [landA]);
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/fees");
  const row = page.locator('[data-testid="fees-plot"]', { hasText: "A-LND-001" });
  await expect(row).toHaveAttribute("data-status", "awaitingApproval");
  await expect(row.getByTestId("fees-plot-fee")).not.toContainText("697,500.00");
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE id = $1`, [landA]);
  await page.context().close();
});

test("owner and finance see fees; agent, reviewer and admin are refused", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["owner", "finance"] as const) {
    const page = await as(browser, baseURL!, role);
    await page.goto("/fees");
    await expect(page.getByTestId("page-fees"), role).toBeVisible();
    await page.context().close();
  }
  for (const role of ["agent", "reviewer", "admin"] as const) {
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "page:fees");
    const page = await as(browser, baseURL!, role);
    await page.goto("/fees");
    await expect(page.getByTestId("access-denied"), role).toBeVisible();
    await expect(page.getByTestId("page-fees")).toHaveCount(0);
    expect(await deniedCount(uid, "page:fees")).toBe(before + 1);
    await page.context().close();
  }
});

test("an agent sees the land plot but not its fee line", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "agent");
  await page.goto(`/assets/${landA}`);
  await expect(page.getByTestId("type-details")).toBeVisible();
  await expect(page.getByTestId("white-land-fee")).toHaveCount(0);
  await page.context().close();
});

test("organization B's manager sees only B's land and cannot open A's plot", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager", "b");
  await page.goto("/fees");
  await expect(page.locator('[data-testid="fees-plot"]', { hasText: "B-LND-001" })).toHaveCount(1);
  await expect(page.locator('[data-testid="fees-plot"]', { hasText: "A-LND-001" })).toHaveCount(0);
  await page.goto(`/assets/${landA}`);
  await expect(page.getByTestId("access-denied")).toBeVisible();
  await page.goto(`/assets/${landB}`);
  await expect(page.getByTestId("white-land-fee")).toBeVisible();
  await page.context().close();
});
