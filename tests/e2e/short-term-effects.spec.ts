import type { Browser, Page } from "@playwright/test";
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
 * After-pilot item 11 step 3c: a unit let by the night is taken out of the
 * lease occupancy, counts as in use for the vacant property fee, and can
 * carry its own expenses.
 *
 * A made-up building with two apartments, both vacant since 2020 and no
 * leases, valued 1,000,000.00. With a vacant fee rate in force it owes the
 * fee. Once unit 1 is let by the night, the building is no longer wholly
 * vacant and owes nothing.
 */

test.describe.configure({ mode: "serial" });

const ASSET = "e2e-stx-bld";
const UNITS = ["e2e-stx-u1", "e2e-stx-u2"];
const OTHER_UNIT = "e2e-stx-other";
let org = "";

async function as(browser: Browser, baseURL: string, role: RoleKey) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role));
  return page;
}

async function cleanUp() {
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = ANY($1)`, [[ASSET, `${ASSET}-2`]]);
  await pool.query(`DELETE FROM "Expense" WHERE "assetId" = $1`, [ASSET]);
  await pool.query(`DELETE FROM "ShortTermPeriod" WHERE "assetId" = $1`, [ASSET]);
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = ANY($1)`, [[ASSET, `${ASSET}-2`]]);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" = ANY($1)`, [
    [ASSET, `${ASSET}-2`],
  ]);
  await pool.query(`DELETE FROM "Asset" WHERE id = ANY($1)`, [[ASSET, `${ASSET}-2`]]);
  await pool.query(`DELETE FROM "FeeParameter" WHERE id = 'e2e-stx-rate'`);
}

test.beforeAll(async () => {
  const ref = await one<{ org: string; owner: string }>(
    `SELECT "organizationId" AS org, "ownerId" AS owner FROM "user" WHERE email = $1`,
    [email("owner")],
  );
  org = ref.org;
  await cleanUp();
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "reviewStatus", "updatedAt")
     VALUES ($1, $3, $4, 'A-E2E-STX-1', 'BUILDING', 'APPROVED', now()),
            ($2, $3, $4, 'A-E2E-STX-2', 'BUILDING', 'APPROVED', now())`,
    [ASSET, `${ASSET}-2`, org, ref.owner],
  );
  await pool.query(
    `INSERT INTO "BuildingDetails" ("assetId", "organizationId", "marketValue")
     VALUES ($1, $3, 1000000), ($2, $3, NULL)`,
    [ASSET, `${ASSET}-2`, org],
  );
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "vacancyStartDate", "updatedAt")
     VALUES ($1, $4, $5, '1', 'APARTMENT', 'VACANT', '2020-01-01', now()),
            ($2, $4, $5, '2', 'APARTMENT', 'VACANT', '2020-01-01', now()),
            ($3, $4, $6, '1', 'APARTMENT', 'VACANT', '2020-01-01', now())`,
    [...UNITS, OTHER_UNIT, org, ASSET, `${ASSET}-2`],
  );
  await pool.query(
    `INSERT INTO "FeeParameter" (id, "organizationId", key, value, "isEstimate", "effectiveFrom", "updatedAt")
     VALUES ('e2e-stx-rate', $1, 'VACANT_FEE_RATE', 2.5, true, '2026-01-03', now())`,
    [org],
  );
});

test.afterAll(cleanUp);

const feeRow = (page: Page) =>
  page.locator('[data-testid="vacant-building"]', { hasText: "A-E2E-STX-1" });
const occupancyCell = (page: Page, code: string) =>
  page
    .locator('[data-testid="unit-link"]', { hasText: code })
    .locator("xpath=ancestor::tr")
    .getByTestId("unit-occupancy");

test("a unit let by the night stops the vacant fee and is not shown as vacant", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/fees");
  await expect(feeRow(page)).toHaveAttribute("data-status", "due");

  const manager = await userId(email("manager"));
  await pool.query(
    `INSERT INTO "ShortTermPeriod" (id, "organizationId", "assetId", "unitId", "startDate", "createdById", "updatedAt")
     VALUES ('e2e-stx-p1', $1, $2, $3, '2026-12-01', $4, now())`,
    [org, ASSET, UNITS[0], manager],
  );
  await page.goto("/fees");
  await expect(feeRow(page)).toHaveAttribute("data-status", "partlyLet");

  await page.goto(`/assets/${ASSET}`);
  await expect(occupancyCell(page, "1")).toHaveAttribute("data-short-term", "yes");
  await expect(occupancyCell(page, "1")).toHaveText("الإيجار قصير المدى");
  await expect(occupancyCell(page, "2")).toHaveAttribute("data-short-term", "no");
  await page.context().close();
});

test("an expense can name a short-term unit of its own building only", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto(`/assets/${ASSET}`);
  const form = page.getByTestId("expense-form");
  // Only units ever let by the night are offered, besides the whole property.
  const options = await form
    .getByTestId("expense-new-unit")
    .locator("option")
    .evaluateAll((els) => els.map((e) => (e as HTMLOptionElement).value));
  expect(options).toEqual(["", UNITS[0]]);
  await form.getByTestId("expense-new-unit").selectOption(UNITS[0]);
  await form.locator('input[name="amount"]').fill("150");
  await form.getByTestId("expense-submit").click();
  const added = page.locator('[data-testid="expense-row"]').first();
  await expect(added.getByTestId("expense-unit")).toHaveText("1");
  const saved = await one<{ unitId: string | null }>(
    `SELECT "unitId" FROM "Expense" WHERE "assetId" = $1`,
    [ASSET],
  );
  expect(saved.unitId).toBe(UNITS[0]);

  // A unit of another building is refused, and nothing is saved.
  const res = await page.request.post(`/api/assets/${ASSET}/expenses`, {
    multipart: { type: "MAINTENANCE", date: "2026-12-10", amount: "75", unitId: OTHER_UNIT },
    headers: { Origin: baseURL! },
  });
  expect(res.status()).toBe(400);
  expect((await res.json()).fieldErrors).toEqual({ unitId: "invalid" });
  const count = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "Expense" WHERE "assetId" = $1`,
    [ASSET],
  );
  expect(Number(count.n)).toBe(1);

  // Back to the whole property through the correction form.
  await page.getByTestId("expense-edit").first().click();
  const edit = page.getByTestId("expense-edit-form");
  await edit.locator("select[name=unitId]").selectOption("");
  await edit.getByTestId("expense-submit").click();
  await expect(added.getByTestId("expense-unit")).toHaveText("العقار كاملًا");
  await page.context().close();
});

test("owners see the unit of an expense but cannot change it", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "owner");
  await page.goto(`/assets/${ASSET}`);
  await expect(page.getByTestId("expense-unit").first()).toBeVisible();
  await expect(page.getByTestId("expense-form")).toHaveCount(0);
  const res = await page.request.post(`/api/assets/${ASSET}/expenses`, {
    multipart: { type: "MAINTENANCE", date: "2026-12-10", amount: "75", unitId: UNITS[0] },
    headers: { Origin: baseURL! },
  });
  expect(res.status()).toBe(403);
  await page.context().close();
});
