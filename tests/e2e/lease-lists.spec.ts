import {
  assetId,
  email,
  expect,
  freshIp,
  one,
  pool,
  signIn,
  test,
  type RoleKey,
} from "../support/e2e";

/**
 * Phase 4 lists (FR-08 to FR-10). Test leases sit on a new unit of the
 * approved building A-BLD-001, with dates far enough back (or ahead) that
 * the figures do not depend on the day the test runs. Names are invented.
 *
 * - "مستأجر سابق": 2019, 12,000 a year paid annually, nothing collected:
 *   12,000 overdue for over a year; ended, no later lease: an alert.
 * - "مستأجر جار" on a second unit: 2020 to 2099, one 12,000 payment due
 *   1 Jan 2020, nothing collected: 12,000 over a year late, and listed as
 *   a leased unit with no collection.
 */

const PAST = "مستأجر سابق";
const RUNNING = "مستأجر جار";

async function addLease(unitCode: string, tenant: string, start: string, end: string) {
  const asset = await assetId("A-BLD-001");
  const { organizationId } = await one<{ organizationId: string }>(
    `SELECT "organizationId" FROM "Asset" WHERE id = $1`,
    [asset],
  );
  const suffix = `${unitCode}_${Date.now()}`;
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $2, $3, $4, 'SHOP', 'VACANT', now()) ON CONFLICT DO NOTHING`,
    [`u_${suffix}`, organizationId, asset, unitCode],
  );
  const unit = await one<{ id: string }>(
    `SELECT id FROM "Unit" WHERE "assetId" = $1 AND code = $2`,
    [asset, unitCode],
  );
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate",
       "annualRent", "paymentFrequency", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, 12000, 'ANNUAL', now())`,
    [`l_${suffix}`, organizationId, unit.id, tenant, start, end],
  );
  await pool.query(
    `INSERT INTO "Payment" (id, "organizationId", "leaseId", "dueDate", "amountDue", "updatedAt")
     VALUES ($1, $2, $3, $4, 12000, now())`,
    [`p_${suffix}`, organizationId, `l_${suffix}`, start],
  );
}

const rowOf = (list: string, tenant: string) => (page: import("@playwright/test").Page) =>
  page.getByTestId(list).locator("tr", { hasText: tenant });

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  // Earlier specs edit this building, which sends it back to draft; these lists
  // need it approved, as it is in the seed.
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE code = 'A-BLD-001'`);
  const done = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "Lease" WHERE "tenantName" = $1`,
    [PAST],
  );
  if (done.n > 0) return;
  await addLease("E2E-LL-1", PAST, "2019-01-01", "2019-12-31");
  await addLease("E2E-LL-2", RUNNING, "2020-01-01", "2099-12-31");
});

test("manager sees the three lists with the hand-calculated figures", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.getByTestId("nav-leases").click();
  await expect(page.getByTestId("page-leases")).toBeVisible();

  const past = rowOf("arrears-list", PAST)(page);
  await expect(past.locator("td").nth(5)).toHaveText("12,000.00 ر.س"); // over a year
  await expect(past.getByTestId("arrears-total")).toHaveText("12,000.00 ر.س");
  await expect(rowOf("arrears-list", RUNNING)(page).getByTestId("arrears-total")).toHaveText(
    "12,000.00 ر.س",
  );

  // The footer adds up the bands, and the bands add up to the total.
  const cells = await page.getByTestId("arrears-sum").locator("td").allTextContents();
  const amount = (s: string) =>
    Math.round(Number(s.replace("ر.س", "").replace(/[^\d.]/g, "")) * 100);
  const [, , upTo90, upTo365, over365, total] = cells.map(amount); // label, hidden tenant cell, bands, total
  expect(upTo90 + upTo365 + over365).toBe(total);
  expect(total).toBeGreaterThanOrEqual(2_400_000);

  await expect(rowOf("alerts-list", PAST)(page).getByTestId("alert-state")).toContainText(
    "أيام منذ الانتهاء",
  );
  await expect(rowOf("alerts-list", RUNNING)(page)).toHaveCount(0);

  await expect(rowOf("uncollected-list", RUNNING)(page)).toHaveCount(1);
  await expect(rowOf("uncollected-list", PAST)(page)).toHaveCount(0);
});

test("a draft asset drops out of arrears and uncollected but keeps its alert", async ({ page }) => {
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'DRAFT' WHERE code = 'A-BLD-001'`);
  try {
    await signIn(page, email("manager"));
    await page.goto("/leases");
    await expect(rowOf("arrears-list", PAST)(page)).toHaveCount(0);
    await expect(rowOf("uncollected-list", RUNNING)(page)).toHaveCount(0);
    await expect(rowOf("alerts-list", PAST)(page)).toContainText("مسودة");
  } finally {
    await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE code = 'A-BLD-001'`);
  }
});

test("each role sees its own scope, and the reviewer and admin are refused", async ({
  browser,
  baseURL,
}) => {
  // Each role in its own window and client address, so sign-in limits do not interfere.
  const pageFor = async (role: RoleKey, org: "a" | "b" = "a") => {
    const context = await browser.newContext({
      baseURL,
      locale: "ar-SA",
      extraHTTPHeaders: { "x-forwarded-for": freshIp() },
    });
    const page = await context.newPage();
    await signIn(page, email(role, org));
    return page;
  };
  const cases: [RoleKey, "a" | "b", boolean][] = [
    ["agent", "a", true], // A-BLD-001 is this agent's
    ["owner", "a", true],
    ["finance", "a", true],
    ["manager", "b", false],
    ["owner", "b", false],
  ];
  for (const [role, org, sees] of cases) {
    const page = await pageFor(role, org);
    await page.goto("/leases");
    await expect(page.getByTestId("page-leases")).toBeVisible();
    await expect(rowOf("arrears-list", PAST)(page)).toHaveCount(sees ? 1 : 0);
    await expect(rowOf("alerts-list", PAST)(page)).toHaveCount(sees ? 1 : 0);
    await page.context().close();
  }
  for (const role of ["reviewer", "admin"] as RoleKey[]) {
    const page = await pageFor(role);
    await page.goto("/leases");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    await expect(page.getByTestId("page-leases")).toHaveCount(0);
    await page.context().close();
  }
});
