import type { Browser } from "@playwright/test";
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
 * Phase 7 step 3: the vacant property fee estimate. A test-only building with
 * two units, both vacant since 2020, is added to organization A, with a
 * vacant fee rate of 2.5% from 2026-01-02 (the seed has 0% from 2026-01-01). Its fee is
 * SAR 14,500,000 x 2.5% = SAR 362,500. A second test building has one let
 * unit, so it pays nothing. Everything added here is removed afterwards.
 */

test.describe.configure({ mode: "serial" });

const BUILDING = "e2e-vacant-building";
const PARTLY_LET = "e2e-partly-let-building";
let orgA = "";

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
  const ids = [BUILDING, PARTLY_LET];
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM "Asset" WHERE id = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM "FeeParameter" WHERE id = 'e2e-vacant-rate'`);
}

test.beforeAll(async () => {
  await clean();
  const land = await one<{ organizationId: string; ownerId: string }>(
    `SELECT "organizationId", "ownerId" FROM "Asset" WHERE code = 'A-BLD-001'`,
  );
  orgA = land.organizationId;
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, 'A-BLD-E2E', 'BUILDING', 'APPROVED', now())`,
    [BUILDING, orgA, land.ownerId],
  );
  await pool.query(
    `INSERT INTO "BuildingDetails" ("assetId", "organizationId", "marketValue") VALUES ($1, $2, 14500000)`,
    [BUILDING, orgA],
  );
  for (const code of ["1", "2"]) {
    await pool.query(
      `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "vacancyStartDate", "updatedAt")
       VALUES ($1, $2, $3, $4, 'APARTMENT', 'VACANT', '2020-01-01', now())`,
      [`${BUILDING}-${code}`, orgA, BUILDING, code],
    );
  }
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, 'A-LET-E2E', 'BUILDING', 'APPROVED', now())`,
    [PARTLY_LET, orgA, land.ownerId],
  );
  await pool.query(
    `INSERT INTO "BuildingDetails" ("assetId", "organizationId", "marketValue") VALUES ($1, $2, 9000000)`,
    [PARTLY_LET, orgA],
  );
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "vacancyStartDate", "updatedAt")
     VALUES ($1, $2, $3, '1', 'APARTMENT', 'OCCUPIED', NULL, now()),
            ($4, $2, $3, '2', 'APARTMENT', 'VACANT', '2020-01-01', now())`,
    [`${PARTLY_LET}-1`, orgA, PARTLY_LET, `${PARTLY_LET}-2`],
  );
  await pool.query(
    `INSERT INTO "FeeParameter" (id, "organizationId", key, value, "isEstimate", "effectiveFrom", "updatedAt")
     VALUES ('e2e-vacant-rate', $1, 'VACANT_FEE_RATE', 2.5, true, '2026-01-02', now())`,
    [orgA],
  );
});
test.afterAll(clean);

const row = (page: import("@playwright/test").Page, code: string) =>
  page.locator('[data-testid="vacant-building"]', { hasText: code });

test("a fully vacant building past the legal period shows its fee; a let one does not", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/fees");
  await expect(row(page, "A-BLD-E2E")).toHaveAttribute("data-status", "due");
  // FR-13: a building vacant for the legal period shows "legally vacant".
  await expect(row(page, "A-BLD-E2E").getByTestId("vacant-building-fee")).toContainText(
    "شاغر نظامًا",
  );
  await expect(row(page, "A-BLD-E2E").getByTestId("vacant-building-fee")).toContainText(
    "362,500.00",
  );
  await expect(row(page, "A-LET-E2E")).toHaveAttribute("data-status", "partlyLet");
  await expect(page.getByTestId("vacant-total")).toContainText("362,500.00");

  await page.goto(`/assets/${BUILDING}`);
  await expect(page.getByTestId("vacant-fee")).toContainText("362,500.00");
  await page.context().close();
});

test("a unit with no vacancy start date makes the building missing data", async ({
  browser,
  baseURL,
}) => {
  await pool.query(`UPDATE "Unit" SET "vacancyStartDate" = NULL WHERE id = $1`, [`${BUILDING}-2`]);
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/fees");
  await expect(row(page, "A-BLD-E2E")).toHaveAttribute("data-status", "missingData");
  await pool.query(`UPDATE "Unit" SET "vacancyStartDate" = '2020-01-01' WHERE id = $1`, [
    `${BUILDING}-2`,
  ]);
  await page.context().close();
});

test("an agent sees the building but not its fee; organization B never sees it", async ({
  browser,
  baseURL,
}) => {
  const seeded = await assetId("A-BLD-001");
  const agent = await as(browser, baseURL!, "agent");
  await agent.goto(`/assets/${seeded}`);
  await expect(agent.getByTestId("type-details")).toBeVisible();
  await expect(agent.getByTestId("vacant-fee")).toHaveCount(0);
  await agent.context().close();

  const other = await as(browser, baseURL!, "manager", "b");
  await other.goto("/fees");
  await expect(row(other, "B-BLD-001")).toHaveCount(1);
  await expect(row(other, "A-BLD-E2E")).toHaveCount(0);
  await other.goto(`/assets/${BUILDING}`);
  await expect(other.getByTestId("access-denied")).toBeVisible();
  await other.context().close();
});
