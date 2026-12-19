import { email, expect, one, pool, signIn, test } from "../support/e2e";

/**
 * Item 13 step 2: cities on the screens. A Jeddah plot (Jeddah has no fee
 * values in the seed) shows as "no rates yet" and stays out of the totals;
 * the city filters narrow the lists; fee values are saved per city; the land
 * form offers the chosen city's priority categories.
 */

test.describe.configure({ mode: "serial" });

const ID = "e2e-city-jeddah";
const CODE = "A-E2E-JED-1";

async function cleanup() {
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "LandDetails" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ID]);
  await pool.query(`DELETE FROM "FeeParameter" WHERE "priorityCategory" = 66`);
}

let ownerId = "";

test.beforeAll(async () => {
  await cleanup();
  const base = await one<{ organizationId: string; ownerId: string }>(
    `SELECT "organizationId", "ownerId" FROM "Asset" WHERE code = 'A-LND-001'`,
  );
  ownerId = base.ownerId;
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, city, "areaSqm",
       "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'LAND', 'jeddah', 9000, 'APPROVED', now())`,
    [ID, base.organizationId, base.ownerId, CODE],
  );
  await pool.query(
    `INSERT INTO "LandDetails" ("assetId", "organizationId", "pricePerSqm") VALUES ($1, $2, 1000)`,
    [ID, base.organizationId],
  );
});
test.afterAll(cleanup);

test("a plot in a city with no rates is listed apart and adds nothing to the totals", async ({
  page,
}) => {
  await signIn(page, email("manager"));
  await page.goto("/fees");
  const listed = page.locator(`[data-testid="fees-no-rates-plot"][data-code="${CODE}"]`);
  await expect(listed).toBeVisible();
  await expect(listed).toContainText("جدة");

  const block = page.getByTestId(`fees-owner-${ownerId}-jeddah`);
  await expect(block.getByTestId("fees-owner-city")).toHaveText("جدة");
  await expect(block.locator('[data-testid="fees-plot"]')).toHaveAttribute(
    "data-status",
    "noCityRates",
  );
  await expect(block.getByTestId("fees-owner-total")).toContainText("0");

  // Filtered to Jeddah, the total is that of the Jeddah block alone: nothing.
  const riyadhTotal = await page.getByTestId("fees-total").innerText();
  await page.goto("/fees?city=jeddah");
  await expect(page.getByTestId(`fees-owner-${ownerId}`)).toHaveCount(0);
  await expect(page.getByTestId(`fees-owner-${ownerId}-jeddah`)).toBeVisible();
  await expect(page.getByTestId("fees-total")).not.toHaveText(riyadhTotal);
  await expect(page.getByTestId("vacant-lead-city")).toContainText("جدة");
});

test("the property list filters by city", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto("/assets");
  await expect(page.locator('[data-testid="tree-asset"][data-code="A-LND-001"]')).toBeVisible();
  await page.getByTestId("filter-city").selectOption("jeddah");
  await page.getByTestId("filter-apply").click();
  await page.waitForURL(/city=jeddah/);
  await expect(page.locator(`[data-testid="tree-asset"][data-code="${CODE}"]`)).toBeVisible();
  await expect(page.locator('[data-testid="tree-asset"][data-code="A-LND-001"]')).toHaveCount(0);
  for (const cell of await page.getByTestId("tree-city").all())
    await expect(cell).toHaveText("جدة");

  // An unknown city in the address is ignored, not an error.
  await page.goto("/assets?city=atlantis");
  await expect(page.locator('[data-testid="tree-asset"][data-code="A-LND-001"]')).toBeVisible();
});

test("net income and classification filter by city too", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto("/classification?city=jeddah");
  await expect(page.getByTestId("filter-city")).toHaveValue("jeddah");
  await expect(page.getByText("A-LND-001")).toHaveCount(0);
  await page.goto("/net-income?city=jeddah");
  await expect(page.getByTestId("filter-city")).toHaveValue("jeddah");
  await expect(page.getByText("A-LND-001")).toHaveCount(0);
});

test("a fee value is saved for the city chosen", async ({ page }) => {
  await signIn(page, email("admin"));
  await page.goto("/settings");
  const form = page.getByTestId("fee-form");
  await form.locator('select[name="key"]').selectOption("WHITE_LAND_RATE");
  await form.locator('select[name="city"]').selectOption("jeddah");
  await form.locator('input[name="priorityCategory"]').fill("66");
  await form.locator('input[name="value"]').fill("1");
  await form.locator('input[name="effectiveFrom"]').fill("2099-01-01");
  await form.getByTestId("fee-save").click();
  await expect(form.getByTestId("fee-saved")).toBeVisible();
  const row = await one<{ city: string }>(
    `SELECT city FROM "FeeParameter" WHERE "priorityCategory" = 66`,
  );
  expect(row.city).toBe("jeddah");
});

test("the land form offers the chosen city's priority categories", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto("/assets/new");
  await page.locator('select[name="type"]').selectOption("LAND");
  await expect(page.getByTestId("no-categories")).toBeVisible();
  await page.locator('select[name="city"]').selectOption("riyadh");
  await expect(page.locator('select[name="priorityCategory"] option')).not.toHaveCount(1);
  await page.locator('select[name="city"]').selectOption("jeddah");
  await expect(page.getByTestId("no-categories")).toBeVisible();
});
