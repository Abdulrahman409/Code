import type { Browser } from "@playwright/test";
import {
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
 * Phase 8 step 2 (FR-16): one card per agent with current figures, for the
 * portfolio manager only. A test agent gets one approved building (4 units,
 * 1 vacant; two instalments due today, one paid) and one approved land plot
 * with no price per m2. Expected: collection 50%, vacancy 25%, completeness
 * 50% with the plot listed. Removed afterwards.
 */

test.describe.configure({ mode: "serial" });

const AGENT = "e2e-agent";
const NAME = "وكيل الاختبار";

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

async function clean() {
  await pool.query(`DELETE FROM "Payment" WHERE id LIKE 'e2e-sc-%'`);
  await pool.query(`DELETE FROM "Lease" WHERE id LIKE 'e2e-sc-%'`);
  await pool.query(`DELETE FROM "Unit" WHERE id LIKE 'e2e-sc-%'`);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" LIKE 'e2e-sc-%'`);
  await pool.query(`DELETE FROM "LandDetails" WHERE "assetId" LIKE 'e2e-sc-%'`);
  await pool.query(`DELETE FROM "Asset" WHERE id LIKE 'e2e-sc-%'`);
  await pool.query(`DELETE FROM "Agent" WHERE id = $1`, [AGENT]);
}

test.beforeAll(async () => {
  await clean();
  const { organizationId: org, ownerId } = await one<{ organizationId: string; ownerId: string }>(
    `SELECT "organizationId", "ownerId" FROM "Asset" WHERE code = 'A-BLD-001'`,
  );
  await pool.query(
    `INSERT INTO "Agent" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, $3, now())`,
    [AGENT, org, NAME],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", "agentId", code, type, "reviewStatus", "areaSqm", "updatedAt")
     VALUES ('e2e-sc-bld', $1, $2, $3, 'A-SC-BLD', 'BUILDING', 'APPROVED', NULL, now()),
            ('e2e-sc-lnd', $1, $2, $3, 'A-SC-LND', 'LAND', 'APPROVED', 1000, now())`,
    [org, ownerId, AGENT],
  );
  await pool.query(
    `INSERT INTO "BuildingDetails" ("assetId", "organizationId", "marketValue") VALUES ('e2e-sc-bld', $1, 5000000)`,
    [org],
  );
  await pool.query(
    `INSERT INTO "LandDetails" ("assetId", "organizationId", "priorityCategory") VALUES ('e2e-sc-lnd', $1, 2)`,
    [org],
  );
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "vacancyStartDate", "updatedAt")
     SELECT 'e2e-sc-u' || u, $1, 'e2e-sc-bld', u::text, 'APARTMENT',
            CASE WHEN u = 4 THEN 'VACANT' ELSE 'OCCUPIED' END::"Occupancy",
            CASE WHEN u = 4 THEN DATE '2026-01-01' END, now()
       FROM generate_series(1, 4) u`,
    [org],
  );
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate",
                          "annualRent", "paymentFrequency", "updatedAt")
     SELECT 'e2e-sc-l' || u, $1, 'e2e-sc-u' || u, 'Test tenant', current_date - 30, current_date + 300,
            12000, 'MONTHLY', now()
       FROM generate_series(1, 3) u`,
    [org],
  );
  await pool.query(
    `INSERT INTO "Payment" (id, "organizationId", "leaseId", "dueDate", "amountDue", "amountCollected", "updatedAt")
     VALUES ('e2e-sc-p1', $1, 'e2e-sc-l1', current_date, 1000, 1000, now()),
            ('e2e-sc-p2', $1, 'e2e-sc-l2', current_date, 1000, 0, now())`,
    [org],
  );
});
test.afterAll(clean);

test("the portfolio manager sees one card per agent with current figures", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/scorecards");
  await expect(page.getByTestId("page-scorecards")).toBeVisible();

  const { count } = await one<{ count: string }>(
    `SELECT count(*) FROM "Agent" WHERE "organizationId" =
       (SELECT "organizationId" FROM "Agent" WHERE id = $1)`,
    [AGENT],
  );
  await expect(page.getByTestId("scorecard")).toHaveCount(Number(count));

  const card = page.locator(`[data-testid="scorecard"][data-agent="${NAME}"]`);
  await expect(card.getByTestId("collection")).toHaveAttribute("data-percent", "50");
  await expect(card.getByTestId("vacancy")).toHaveAttribute("data-percent", "25");
  await expect(card.getByTestId("completeness")).toHaveAttribute("data-percent", "50");
  await card.getByTestId("incomplete").locator("summary").click();
  await expect(card.getByTestId("incomplete-asset")).toHaveCount(1);
  await expect(card.getByTestId("incomplete-asset")).toHaveAttribute("data-code", "A-SC-LND");
  await expect(card.getByTestId("incomplete-asset")).toContainText("سعر المتر");
  await page.context().close();
});

test("organization B's manager never sees A's agents", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager", "b");
  await page.goto("/scorecards");
  await expect(page.getByTestId("page-scorecards")).toBeVisible();
  await expect(page.locator(`[data-testid="scorecard"][data-agent="${NAME}"]`)).toHaveCount(0);
  await page.context().close();
});

test("other roles are refused and the refusal is logged", async ({ browser, baseURL }) => {
  for (const role of ["owner", "agent", "reviewer", "finance", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "page:scorecards");
    await page.goto("/scorecards");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    expect(await deniedCount(uid, "page:scorecards")).toBe(before + 1);
    await page.context().close();
  }
});
