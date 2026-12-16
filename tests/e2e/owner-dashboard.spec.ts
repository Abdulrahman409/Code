import type { Browser, Page } from "@playwright/test";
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
 * Phase 8 "done when": the owner page opens in under 3 seconds and fits one
 * desktop screen, at pilot scale (a few hundred units, brief section 1).
 *
 * The test adds 40 approved buildings of 10 let units each (400 units) to
 * owner A, each unit with one paid and one unpaid instalment of SAR 1,000,
 * and each building with a market value of SAR 1,000,000. They are removed
 * afterwards. Figures are checked as the change they make to the page.
 */

test.describe.configure({ mode: "serial" });

const BUILDINGS = 40;
const UNITS = 10;
const DESKTOP = { width: 1366, height: 768 };

async function as(browser: Browser, baseURL: string, role: RoleKey, org: "a" | "b" = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    viewport: DESKTOP,
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org));
  return page;
}

async function clean() {
  await pool.query(
    `DELETE FROM "Payment" WHERE "leaseId" IN
       (SELECT l.id FROM "Lease" l JOIN "Unit" u ON u.id = l."unitId" WHERE u."assetId" LIKE 'e2e-ps-%')`,
  );
  await pool.query(
    `DELETE FROM "Lease" WHERE "unitId" IN (SELECT id FROM "Unit" WHERE "assetId" LIKE 'e2e-ps-%')`,
  );
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" LIKE 'e2e-ps-%'`);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" LIKE 'e2e-ps-%'`);
  await pool.query(`DELETE FROM "Asset" WHERE id LIKE 'e2e-ps-%'`);
}

async function loadPilotScale() {
  const { organizationId, ownerId } = await one<{ organizationId: string; ownerId: string }>(
    `SELECT "organizationId", "ownerId" FROM "Asset" WHERE code = 'A-BLD-001'`,
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "reviewStatus", "updatedAt")
     SELECT 'e2e-ps-' || b, $1, $2, 'A-PS-' || lpad(b::text, 3, '0'), 'BUILDING', 'APPROVED', now()
       FROM generate_series(1, $3::int) b`,
    [organizationId, ownerId, BUILDINGS],
  );
  await pool.query(
    `INSERT INTO "BuildingDetails" ("assetId", "organizationId", "marketValue")
     SELECT 'e2e-ps-' || b, $1, 1000000 FROM generate_series(1, $2::int) b`,
    [organizationId, BUILDINGS],
  );
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     SELECT 'e2e-ps-' || b || '-' || u, $1, 'e2e-ps-' || b, u::text, 'APARTMENT', 'OCCUPIED', now()
       FROM generate_series(1, $2::int) b, generate_series(1, $3::int) u`,
    [organizationId, BUILDINGS, UNITS],
  );
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate",
                          "annualRent", "paymentFrequency", "updatedAt")
     SELECT 'l-' || id, $1, id, 'Test tenant', current_date - 60, current_date + 300, 12000,
            'MONTHLY', now()
       FROM "Unit" WHERE "assetId" LIKE 'e2e-ps-%'`,
    [organizationId],
  );
  await pool.query(
    `INSERT INTO "Payment" (id, "organizationId", "leaseId", "dueDate", "amountDue",
                            "amountCollected", "collectionDate", "updatedAt")
     SELECT 'p1-' || id, $1, id, current_date - 30, 1000, 1000, current_date - 30, now()
       FROM "Lease" WHERE id LIKE 'l-e2e-ps-%'
     UNION ALL
     SELECT 'p2-' || id, $1, id, current_date - 10, 1000, 0, NULL, now()
       FROM "Lease" WHERE id LIKE 'l-e2e-ps-%'`,
    [organizationId],
  );
}

/** "ريال 30,000.00" or "2 من 3" to its numbers. */
const amount = async (page: Page, testId: string) =>
  Number(
    ((await page.getByTestId(testId).innerText()).match(/[\d,]+\.\d{2}/)?.[0] ?? "").replace(
      /,/g,
      "",
    ),
  );
const causeAmount = async (page: Page, cause: string) =>
  Number(
    (
      (
        await page
          .locator(`[data-testid="cause"][data-cause="${cause}"]`)
          .getByTestId("cause-amount")
          .innerText()
      ).match(/[\d,]+\.\d{2}/)?.[0] ?? ""
    ).replace(/,/g, ""),
  );
const counts = async (page: Page, testId: string) =>
  ((await page.getByTestId(testId).innerText()).match(/\d+/g) ?? []).map(Number);

test.beforeAll(clean);
test.afterAll(clean);

test("at pilot scale the owner page opens in under 3 seconds and fits one desktop screen", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "owner");
  await page.goto("/dashboard");
  const before = {
    assets: (await counts(page, "approved-count"))[0],
    value: await amount(page, "market-value"),
    // "No units" reads as none let out of none.
    units: [...(await counts(page, "units-let")), 0, 0].slice(0, 2),
    recentRent: await causeAmount(page, "rentUpTo90"),
  };

  await loadPilotScale();

  const started = Date.now();
  await page.goto("/dashboard");
  await expect(page.getByTestId("top-actions")).toBeVisible();
  const elapsed = Date.now() - started;
  expect(elapsed).toBeLessThan(3000);

  expect((await counts(page, "approved-count"))[0]).toBe(before.assets + BUILDINGS);
  expect(await amount(page, "market-value")).toBe(before.value + BUILDINGS * 1_000_000);
  expect(await counts(page, "units-let")).toEqual([
    before.units[0] + BUILDINGS * UNITS,
    before.units[1] + BUILDINGS * UNITS,
  ]);
  // One unpaid SAR 1,000 instalment per unit, 10 days late.
  expect(await causeAmount(page, "rentUpTo90")).toBe(before.recentRent + BUILDINGS * UNITS * 1000);
  await expect(page.getByTestId("top-action")).toHaveCount(10);

  // Everything, the top ten list included, is above the fold: no scrolling.
  // Measured once the page's entrance motion has settled.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
  const fits = await page.evaluate(() => {
    const scroller = document.scrollingElement!;
    const main = document.querySelector('[data-testid="page-dashboard"]')!;
    return {
      noPageScroll: scroller.scrollHeight <= window.innerHeight,
      scrollHeight: scroller.scrollHeight,
      bottom: main.getBoundingClientRect().bottom,
      height: window.innerHeight,
    };
  });
  expect(fits, JSON.stringify(fits)).toMatchObject({ noPageScroll: true });
  expect(fits.bottom).toBeLessThanOrEqual(fits.height);
  await page.context().close();
});

test("each owner sees only their own assets", async ({ browser, baseURL }) => {
  const a = await as(browser, baseURL!, "owner");
  await a.goto("/dashboard");
  await expect(a.locator('[data-testid="top-action"][data-code^="B-"]')).toHaveCount(0);
  await a.context().close();

  const b = await as(browser, baseURL!, "owner", "b");
  await b.goto("/dashboard");
  await expect(b.getByTestId("page-dashboard")).toBeVisible();
  await expect(b.locator('[data-testid="top-action"][data-code^="A-"]')).toHaveCount(0);
  expect((await counts(b, "approved-count"))[0]).toBeLessThan(BUILDINGS);
  await b.context().close();
});

test("roles without the owner page are refused and the refusal is logged", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["agent", "reviewer", "finance", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "page:dashboard");
    await page.goto("/dashboard");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    expect(await deniedCount(uid, "page:dashboard")).toBe(before + 1);
    await page.context().close();
  }
});
