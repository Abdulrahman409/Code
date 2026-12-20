import type { Browser } from "@playwright/test";
import { email, expect, freshIp, one, pool, signIn, test, type RoleKey } from "../support/e2e";

/**
 * Co-owned properties, step 3: past months by share. A frozen month keeps the
 * deed's shares as they stood when it was frozen, and a co-owner sees their
 * share of it, even after the shares change (decided 19 December 2026).
 *
 * A made-up building, held 5 of 8 by a new lead owner and 3 of 8 by the
 * seeded owner account, with 10,000.01 due and collected in the month just
 * ended. The month is frozen again with the building in it:
 *   whole 1,000,001 halalas; 3 of 8 = 375,000.375 -> 375,000 (3,750.00)
 */

test.describe.configure({ mode: "serial" });

const CODE = "A-E2E-SHT-1";
const ID = "e2e-sht-asset";
const LEAD = "e2e-sht-lead";

/** "2026-11" for the month before the current one in Riyadh. */
function lastMonth(): string {
  const now = new Date(Date.now() + 3 * 3600e3);
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}
const MONTH = lastMonth();

async function as(browser: Browser, baseURL: string, role: RoleKey) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role));
  return { context, page };
}

async function cleanUp() {
  await pool.query(`DELETE FROM "Payment" WHERE "leaseId" = 'e2e-sht-lease'`);
  await pool.query(`DELETE FROM "Lease" WHERE id = 'e2e-sht-lease'`);
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "AssetShare" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ID]);
  await pool.query(`DELETE FROM "Owner" WHERE id = $1`, [LEAD]);
}

let org = "";
let coOwner = "";
let saved: { snapshot: unknown; rows: unknown } | null = null;

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; owner: string }>(
    `SELECT "organizationId" AS org, "ownerId" AS owner FROM "user" WHERE email = $1`,
    [email("owner")],
  );
  org = ref.org;
  coOwner = ref.owner;
  const start = `${MONTH}-01`;
  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, 'مالك رئيسي للاتجاهات', now())`,
    [LEAD, org],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "shareTotal", "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'WAREHOUSE', 8, 'APPROVED', now())`,
    [ID, org, LEAD, CODE],
  );
  await pool.query(
    `INSERT INTO "AssetShare" ("organizationId", "assetId", "ownerId", parts, "updatedAt")
     VALUES ($1, $2, $3, 5, now()), ($1, $2, $4, 3, now())`,
    [org, ID, LEAD, coOwner],
  );
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ('e2e-sht-unit', $1, $2, 'W1', 'SUB_WAREHOUSE', 'OCCUPIED', now())`,
    [org, ID],
  );
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate", "annualRent", "paymentFrequency", "updatedAt")
     VALUES ('e2e-sht-lease', $1, 'e2e-sht-unit', 'مستأجر تجريبي', $2::date - interval '2 months', $2::date + interval '10 months', 120000.12, 'MONTHLY', now())`,
    [org, start],
  );
  await pool.query(
    `INSERT INTO "Payment" (id, "organizationId", "leaseId", "dueDate", "amountDue", "amountCollected", "collectionDate", "updatedAt")
     VALUES ('e2e-sht-p1', $1, 'e2e-sht-lease', $2::date + 4, 10000.01, 10000.01, $2::date + 4, now())`,
    [org, start],
  );
  // Freeze the month just ended again, now with the building and its shares.
  // The month as it was is kept and put back afterwards, so other specs see
  // exactly the month the job froze.
  saved = await one<{ snapshot: unknown; rows: unknown }>(
    `SELECT row_to_json(s) AS snapshot,
       (SELECT json_agg(m) FROM "AssetMonth" m WHERE m."snapshotMonthId" = s.id) AS rows
     FROM "SnapshotMonth" s WHERE s."organizationId" = $1 AND s.month = $2::date`,
    [org, start],
  );
  await pool.query(`DELETE FROM "SnapshotMonth" WHERE "organizationId" = $1 AND month = $2::date`, [
    org,
    start,
  ]);
  // As if the server had stopped while writing the month: a claim with no
  // rows, never marked ready. The next request must replace it.
  await pool.query(
    `INSERT INTO "SnapshotMonth" (id, "organizationId", month, rebuilt, "frozenAt", ready)
     VALUES ('e2e-sht-abandoned', $1, $2::date, false, now() - interval '10 minutes', false)`,
    [org, start],
  );
});

test.afterAll(async () => {
  if (saved) {
    await pool.query(
      `DELETE FROM "SnapshotMonth" WHERE "organizationId" = $1 AND month = $2::date`,
      [org, `${MONTH}-01`],
    );
    await pool.query(
      `INSERT INTO "SnapshotMonth" SELECT * FROM json_populate_record(null::"SnapshotMonth", $1)`,
      [JSON.stringify(saved.snapshot)],
    );
    if (saved.rows)
      await pool.query(
        `INSERT INTO "AssetMonth" SELECT * FROM json_populate_recordset(null::"AssetMonth", $1)`,
        [JSON.stringify(saved.rows)],
      );
  }
  await cleanUp();
});

const NOTE = "بحسب أجزاء الصك كما كانت عند تثبيت كل شهر";

test("the month is frozen with the deed's shares; staff see it whole", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await as(browser, baseURL!, "manager");
  const row = page.locator(`[data-testid="month-row"][data-code="${CODE}"]`);
  // The first request after a month ends freezes it, and a month is shown
  // only once all its rows are written, so the first load is already whole.
  await page.goto(`/trends/${MONTH}`);
  await expect(row).toHaveAttribute("data-collected", "1000001");
  expect(
    await one<{ ready: boolean; n: string }>(
      `SELECT bool_and(ready) AS ready, count(*) AS n FROM "SnapshotMonth"
       WHERE "organizationId" = $1 AND month = $2::date`,
      [org, `${MONTH}-01`],
    ),
  ).toEqual({ ready: true, n: "1" });
  await expect(row.getByTestId("share-tag")).toHaveCount(0);
  await expect(page.getByTestId("by-share-note")).toHaveCount(0);

  const frozen = await one<{ shareTotal: number; shareHolders: unknown }>(
    `SELECT "shareTotal", "shareHolders" FROM "AssetMonth" WHERE "assetId" = $1 AND month = $2::date`,
    [ID, `${MONTH}-01`],
  );
  expect(frozen.shareTotal).toBe(8);
  expect(frozen.shareHolders).toEqual([
    { ownerId: LEAD, parts: 5 },
    { ownerId: coOwner, parts: 3 },
  ]);
  await context.close();
});

test("a co-owner sees their share of the month, by the shares frozen with it", async ({
  browser,
  baseURL,
}) => {
  // The shares change after the month was frozen; the month keeps 3 of 8.
  await pool.query(`UPDATE "AssetShare" SET parts = 4 WHERE "assetId" = $1`, [ID]);

  const { context, page } = await as(browser, baseURL!, "owner");
  await page.goto(`/trends/${MONTH}`);
  await expect(page.getByTestId("by-share-note")).toContainText(NOTE);
  const row = page.locator(`[data-testid="month-row"][data-code="${CODE}"]`);
  await expect(row).toHaveAttribute("data-collected", "375000");
  await expect(row.getByTestId("share-tag")).toHaveText("حصتك: 3 من 8");

  await page.goto("/trends");
  await expect(page.getByTestId("by-share-note")).toContainText(NOTE);

  await page.goto(`/trends/${MONTH}/${ID}`);
  await expect(page.getByTestId("page-trends-property")).toBeVisible();
  await expect(page.getByTestId("share-tag")).toHaveText("حصتك: 3 من 8");
  const shown = (await page.getByTestId("frozen-rentCollected").innerText()).replace(/[,.]/g, "");
  expect(Number(shown)).toBe(375000);
  await context.close();
});
