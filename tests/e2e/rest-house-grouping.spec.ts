import { email, expect, one, pool, signIn, test } from "../support/e2e";

/**
 * Rest houses are shown and counted under buildings (decided 17 December
 * 2026). Only the screens group them: the rest house keeps its own type, its
 * built-in unit and pays no fee. A test-only approved rest house is added to
 * organization A and removed afterwards.
 */

test.describe.configure({ mode: "serial" });

const ID = "e2e-rest-house-grouping";

async function clean() {
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "RestHouseDetails" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ID]);
}

test.beforeAll(async () => {
  await clean();
  const a = await one<{ organizationId: string; ownerId: string }>(
    `SELECT "organizationId", "ownerId" FROM "Asset" WHERE code = 'A-BLD-001'`,
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, 'A-RST-E2E', 'REST_HOUSE', 'APPROVED', now())`,
    [ID, a.organizationId, a.ownerId],
  );
  await pool.query(
    `INSERT INTO "RestHouseDetails" ("assetId", "organizationId", "marketValue") VALUES ($1, $2, 2500000)`,
    [ID, a.organizationId],
  );
});
test.afterAll(clean);

async function approvedByType() {
  const rows = await pool.query<{ type: string; n: string }>(
    `SELECT a.type, count(*) AS n FROM "Asset" a
     WHERE a."reviewStatus" = 'APPROVED'
       AND a."ownerId" = (SELECT "ownerId" FROM "Asset" WHERE code = 'A-BLD-001')
     GROUP BY a.type`,
  );
  const n = (t: string) => Number(rows.rows.find((r) => r.type === t)?.n ?? 0);
  return {
    LAND: n("LAND"),
    WAREHOUSE: n("WAREHOUSE"),
    BUILDING: n("BUILDING"),
    REST: n("REST_HOUSE"),
  };
}

test("the owner page counts rest houses under buildings, in three tiles", async ({ page }) => {
  const c = await approvedByType();
  expect(c.REST).toBeGreaterThanOrEqual(1);

  await signIn(page, email("owner"));
  await page.goto("/dashboard");
  const tiles = page.getByTestId("type-tile");
  await expect(tiles).toHaveCount(3);
  await expect(tiles.nth(0)).toHaveAttribute("data-type", "LAND");
  await expect(tiles.nth(1)).toHaveAttribute("data-type", "WAREHOUSE");
  const building = page.locator('[data-testid="type-tile"][data-type="BUILDING"]');
  // Arabic counts one and two by the word's own form, without a digit.
  const n = c.BUILDING + c.REST;
  await expect(building).toContainText(
    n === 1 ? "مبنى واحد" : n === 2 ? "مبنيان" : n <= 10 ? `${n} مبانٍ` : `${n}`,
  );
  await expect(building.getByTestId("rest-house-share")).toContainText("منها");
});

test("the overview counts rest houses under buildings", async ({ page }) => {
  const c = await approvedByType();
  await signIn(page, email("owner"));
  await page.goto("/overview");
  await expect(page.getByTestId("page-overview")).toBeVisible();
  const text = await page.locator("main").innerText();
  expect(text).toContain(`مبانٍ ${c.BUILDING + c.REST}`);
});

test("type pickers list a rest house as a kind of building", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto("/assets/new");
  await expect(page.locator('select[name="type"] option[value="REST_HOUSE"]')).toHaveText(
    "استراحة (ضمن المباني)",
  );
});

test("a rest house keeps its own type and pays no vacant fee", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto("/fees");
  await expect(page.getByTestId("page-fees")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("A-RST-E2E");
  const row = await one<{ type: string }>(`SELECT type FROM "Asset" WHERE id = $1`, [ID]);
  expect(row.type).toBe("REST_HOUSE");
});
