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
 * Who sees the monthly trends (after-pilot item 10, step 3), from the "done when":
 * - The owner, the portfolio manager and finance see them; agents, reviewers
 *   and the admin are refused on every trends page, and the refusal is logged.
 * - Owners see only their own properties' frozen rows.
 * - Another company's months and property IDs are refused and logged.
 * - A correction after a month is frozen shows the note, while the frozen
 *   figure stays as it was.
 *
 * All test data is invented.
 */

const P = "e2e-trd";
const OTHER_CODE = "A-E2E-TRD-OTHER";

test.describe.configure({ mode: "serial" });

async function pageFor(browser: Browser, baseURL: string, role: RoleKey, org: "a" | "b" = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org));
  return page;
}

/** "2026-11" for the month before the current one in Riyadh. */
function lastMonth(): string {
  const now = new Date(Date.now() + 3 * 3600e3);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 7);
}

const month = lastMonth();
let bldId = "";
let bldStatus = "";
let otherId = "";

async function cleanUp() {
  await pool.query(`DELETE FROM "Payment" WHERE id LIKE $1`, [`${P}%`]);
  // Also any row the job froze for the test property when the months were first frozen.
  await pool.query(`DELETE FROM "AssetMonth" WHERE id LIKE $1 OR "assetId" = $2`, [
    `${P}%`,
    `${P}-asset`,
  ]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [`${P}-asset`]);
  await pool.query(`DELETE FROM "Owner" WHERE id = $1`, [`${P}-owner`]);
}

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; bld: string; status: string }>(
    `SELECT "organizationId" AS org, id AS bld, "reviewStatus" AS status
       FROM "Asset" WHERE code = 'A-BLD-001'`,
  );
  bldId = ref.bld;
  bldStatus = ref.status;
  // Other specs may leave the building waiting for review; today's figures need it approved.
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE id = $1`, [bldId]);

  // A property of another owner in the same company, with a frozen row for last month.
  otherId = `${P}-asset`;
  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, 'مالك آخر للاختبار', now())`,
    [`${P}-owner`, ref.org],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'WAREHOUSE', 'APPROVED', now())`,
    [otherId, ref.org, `${P}-owner`, OTHER_CODE],
  );
});

test.afterAll(async () => {
  await cleanUp();
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = $2::"ReviewStatus" WHERE id = $1`, [
    bldId,
    bldStatus,
  ]);
});

/** Adds the other owner's frozen row once the months exist (they freeze on the first request). */
async function addOtherRow() {
  const snap = await one<{ id: string; org: string }>(
    `SELECT s.id, s."organizationId" AS org FROM "SnapshotMonth" s
       JOIN "Asset" a ON a."organizationId" = s."organizationId"
      WHERE a.id = $1 AND s.month = $2::date`,
    [bldId, `${month}-01`],
  );
  await pool.query(
    `INSERT INTO "AssetMonth" (id, "organizationId", "snapshotMonthId", month, "assetId", "assetType",
       "ownerId", "rentDue", "rentCollected", "unitCount", "letUnitCount", "arrearsUpTo90",
       "arrearsUpTo365", "arrearsOver365", "whiteLandFee", "vacantFee", "incomeInMonth",
       "expensesInMonth", "netIncome12")
     VALUES ($1, $2, $3, $4::date, $5, 'WAREHOUSE', $6, 700, 700, 1, 1, 0, 0, 0, 0, 0, 700, 0, 700)
     ON CONFLICT DO NOTHING`,
    [`${P}-row`, snap.org, snap.id, `${month}-01`, otherId, `${P}-owner`],
  );
}

test("agents, reviewers and the admin are refused on every trends page, and it is logged", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["agent", "reviewer", "admin"] as RoleKey[]) {
    const page = await pageFor(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "page:trends");
    for (const path of ["/trends", `/trends/${month}`, `/trends/${month}/${bldId}`]) {
      await page.goto(path);
      await expect(page.getByTestId("access-denied"), `${role} ${path}`).toBeVisible();
      await expect(page.getByTestId("trend-row")).toHaveCount(0);
      await expect(page.getByTestId("month-row")).toHaveCount(0);
    }
    expect(await deniedCount(uid, "page:trends")).toBe(before + 3);
    await page.context().close();
  }
});

test("owner, manager and finance open the trends; only the manager sees the other owner", async ({
  browser,
  baseURL,
}) => {
  // The first request freezes the months; then the other owner's row can be added.
  const manager = await pageFor(browser, baseURL!, "manager");
  await manager.goto("/trends");
  await expect(manager.getByTestId("page-trends")).toBeVisible();
  await addOtherRow();

  await manager.goto(`/trends/${month}`);
  await expect(manager.locator(`[data-testid="month-row"][data-code="${OTHER_CODE}"]`)).toHaveCount(
    1,
  );
  await manager.context().close();

  const finance = await pageFor(browser, baseURL!, "finance");
  await finance.goto(`/trends/${month}`);
  await expect(finance.locator(`[data-testid="month-row"][data-code="${OTHER_CODE}"]`)).toHaveCount(
    1,
  );
  await finance.context().close();

  const owner = await pageFor(browser, baseURL!, "owner");
  const uid = await userId(email("owner"));
  await owner.goto(`/trends/${month}`);
  await expect(owner.getByTestId("page-trends-month")).toBeVisible();
  await expect(owner.locator(`[data-testid="month-row"][data-code="${OTHER_CODE}"]`)).toHaveCount(
    0,
  );
  const before = await deniedCount(uid, "page:trends-property");
  await owner.goto(`/trends/${month}/${otherId}`);
  await expect(owner.getByTestId("access-denied")).toBeVisible();
  expect(await deniedCount(uid, "page:trends-property")).toBe(before + 1);
  await owner.context().close();
});

test("another company's property and month pages are refused and logged", async ({
  browser,
  baseURL,
}) => {
  const page = await pageFor(browser, baseURL!, "manager", "b");
  const uid = await userId(email("manager", "b"));
  await page.goto("/trends");
  await expect(page.getByTestId("page-trends")).toBeVisible();
  await page.goto(`/trends/${month}`);
  const codes = await page
    .getByTestId("month-row")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-code")));
  expect(codes.every((c) => c?.startsWith("B-"))).toBe(true);

  const before = await deniedCount(uid, "page:trends-property");
  for (const id of [bldId, otherId]) {
    await page.goto(`/trends/${month}/${id}`);
    await expect(page.getByTestId("access-denied")).toBeVisible();
  }
  expect(await deniedCount(uid, "page:trends-property")).toBe(before + 2);

  // A month that is not a month is refused too, without reaching the database.
  const monthBefore = await deniedCount(uid, "page:trends-month");
  await page.goto("/trends/2026-13");
  await expect(page.getByTestId("access-denied")).toBeVisible();
  expect(await deniedCount(uid, "page:trends-month")).toBe(monthBefore + 1);
  await page.context().close();
});

test("a payment recorded after freezing shows the note; the frozen figure stays", async ({
  browser,
  baseURL,
}) => {
  const page = await pageFor(browser, baseURL!, "manager");
  await page.goto("/trends");
  const line = page.locator(`[data-testid="trend-row"][data-month="${month}"]`);
  const frozenCollected = await line.getAttribute("data-collected");
  const amount = (text: string) => Number(text.replace(/[,.]/g, ""));

  // Other specs may already have corrected this building's month; start from
  // what today's records give before the new payment.
  await page.goto(`/trends/${month}/${bldId}`);
  const frozenBld = await page.getByTestId("frozen-rentCollected").innerText();
  const nowBefore = (await page.getByTestId("property-changed").count())
    ? amount(await page.getByTestId("now-rentCollected").innerText())
    : amount(frozenBld);

  // Rent of 500.00 due and collected in the frozen month, entered only now.
  const lease = await one<{ id: string; org: string }>(
    `SELECT l.id, l."organizationId" AS org FROM "Lease" l JOIN "Unit" u ON u.id = l."unitId"
      WHERE u."assetId" = $1 ORDER BY l."createdAt" LIMIT 1`,
    [bldId],
  );
  await pool.query(
    `INSERT INTO "Payment" (id, "organizationId", "leaseId", "dueDate", "amountDue", "amountCollected", "collectionDate", "updatedAt")
     VALUES ($1, $2, $3, $4::date, 500, 500, $4::date, now())`,
    [`${P}-pay`, lease.org, lease.id, `${month}-15`],
  );

  await page.goto("/trends");
  await expect(line).toHaveAttribute("data-collected", frozenCollected!);
  expect(Number(await line.getAttribute("data-changed"))).toBeGreaterThan(0);
  await expect(page.getByTestId("trends-changed-note")).toBeVisible();

  await page.goto(`/trends/${month}`);
  const row = page.locator(`[data-testid="month-row"][data-code="A-BLD-001"]`);
  await expect(row).toHaveAttribute("data-changed", "1");
  await expect(page.getByTestId("month-changed-note")).toBeVisible();

  await page.goto(`/trends/${month}/${bldId}`);
  await expect(page.getByTestId("property-changed")).toBeVisible();
  await expect(page.getByTestId("frozen-rentCollected")).toHaveText(frozenBld);
  const now = amount(await page.getByTestId("now-rentCollected").innerText());
  const was = amount(frozenBld);
  expect(now - nowBefore).toBe(50000);
  await expect(page.locator(`[data-testid="payment-row"][data-collected="50000"]`)).toHaveCount(1);

  // Nothing in the frozen tables moved.
  const stored = await one<{ c: string }>(
    `SELECT "rentCollected"::text AS c FROM "AssetMonth" WHERE "assetId" = $1 AND month = $2::date`,
    [bldId, `${month}-01`],
  );
  expect(Math.round(Number(stored.c) * 100)).toBe(was);
  await page.context().close();
});
