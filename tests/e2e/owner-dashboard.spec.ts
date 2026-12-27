import { devices, type Browser, type Page } from "@playwright/test";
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

async function as(
  browser: Browser,
  baseURL: string,
  role: RoleKey,
  org: "a" | "b" = "a",
  phone = false,
) {
  const context = await browser.newContext({
    ...(phone ? devices["iPhone 13"] : { viewport: DESKTOP }),
    baseURL,
    locale: "ar-SA",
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

/** "30,000.00 ر.س" or "2 من 3" to its numbers. */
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

// The tests below run with the pilot-scale buildings still loaded: ten action
// rows, each a building with SAR 10,000 of unpaid rent.
const riyals = (text: string) => Number((text.match(/[\d,]+\.\d{2}/)?.[0] ?? "").replace(/,/g, ""));

test("two separate figures lead: arrears due and expected yearly fees", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "owner");
  await page.goto("/dashboard");
  await expect(page.getByTestId("top-actions")).toBeVisible();
  await expect(page.getByTestId("at-risk")).toHaveCount(0);

  const rent =
    (await causeAmount(page, "rentUpTo90")) +
    (await causeAmount(page, "rentUpTo365")) +
    (await causeAmount(page, "rentOver365"));
  const fees = (await causeAmount(page, "whiteLand")) + (await causeAmount(page, "vacant"));
  expect(rent).toBeGreaterThan(0);
  await expect.poll(() => amount(page, "arrears-due")).toBeCloseTo(rent, 2);
  await expect.poll(() => amount(page, "fees-expected")).toBeCloseTo(fees, 2);

  // Each row names the property, not only its code.
  const names = await page.getByTestId("top-action-name").allInnerTexts();
  expect(names).toHaveLength(10);
  for (const name of names) expect(name.trim().length).toBeGreaterThan(1);

  // The title promises no fixed number, the table is named, the figures are explained.
  const table = page.getByTestId("top-actions");
  await expect(page.locator("#top-actions-title")).not.toContainText("عشرة");
  await expect(table).toHaveAttribute("aria-labelledby", "top-actions-title");
  expect(await table.locator("thead th:not([scope=col])").count()).toBe(0);
  const how = page.getByTestId("how-calculated");
  await expect(how.locator("li").first()).toBeHidden();
  await how.locator("summary").click();
  await expect(how.locator("li")).toHaveCount(4);
  await expect(how.locator("li").first()).toBeVisible();
  await page.context().close();
});

test("on a phone each row shows its action, links are finger-sized and nothing scrolls sideways", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "owner", "a", true);
  await page.goto("/dashboard");
  const rows = page.getByTestId("top-action");
  await expect(rows).toHaveCount(10);
  for (let i = 0; i < 10; i++) {
    await expect(rows.nth(i).getByTestId("row-action")).toBeVisible();
    await expect(rows.nth(i).getByTestId("row-action")).not.toBeEmpty();
  }
  for (const link of [
    rows.first().getByRole("link"),
    page.locator('a[href="/classification"].tap'),
  ]) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  // The export buttons sit at the foot of the page, below the table.
  const exportsTop = (await page.getByTestId("page-exports").boundingBox())!.y;
  const table = (await page.getByTestId("top-actions").boundingBox())!;
  expect(exportsTop).toBeGreaterThanOrEqual(table.y + table.height);
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  await page.context().close();
});

test("the drawer says why a property is on the action list, to the roles that may know", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "owner");
  await page.goto("/dashboard");
  const row = page.getByTestId("top-action").first();
  const rowAmount = riyals(await row.locator("td").last().innerText());
  await row.getByRole("link").click();
  const why = page.getByTestId("drawer").getByTestId("peek-why");
  await expect(why).toBeVisible();
  await expect(why.getByTestId("peek-action")).not.toBeEmpty();
  // The amounts in the drawer add up to the row's value at risk.
  const parts = await why.getByTestId("peek-at-risk").locator("dd").allInnerTexts();
  expect(parts.map(riyals).reduce((s, n) => s + n, 0)).toBeCloseTo(rowAmount, 2);
  await page.context().close();

  // Finance may read the classification; the agent assigned to the building may not.
  await pool.query(
    `UPDATE "Asset" SET "agentId" = (SELECT "agentId" FROM "user" WHERE email = 'agent.a@example.test')
      WHERE id = 'e2e-ps-1'`,
  );
  const finance = await as(browser, baseURL!, "finance");
  await finance.goto("/peek/asset/e2e-ps-1");
  await expect(finance.getByTestId("peek-why")).toBeVisible();
  await finance.context().close();
  const agent = await as(browser, baseURL!, "agent");
  await agent.goto("/peek/asset/e2e-ps-1");
  await expect(agent.getByTestId("peek")).toBeVisible();
  await expect(agent.getByTestId("peek-why")).toHaveCount(0);
  await agent.context().close();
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
