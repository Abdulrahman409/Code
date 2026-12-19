import type { Browser } from "@playwright/test";
import {
  deniedCount,
  email,
  expect,
  formFields,
  freshIp,
  one,
  pool,
  postAction,
  signIn,
  test,
  userId,
  type RoleKey,
} from "../support/e2e";

/**
 * Design gaps D18: the tenant's report page shows six fixed tiles, each
 * mapped by the company to one of its job types; every request gets a
 * ticket number "MT-<year>-<0001>" counting up per company and restarting
 * each January. Done when:
 * - the manager maps the tiles; a tile left empty disappears from the page
 *   and is refused if sent anyway;
 * - ticket numbers count up per company, separately for each company, and
 *   cannot be changed afterwards;
 * - the wrong role and another company cannot change the mapping (refused
 *   and logged), and another company's job type cannot be chosen.
 *
 * All test data is invented.
 */

const P = "e2e-tiles";
const TOKEN = `${P}-`.padEnd(32, "x");
const DESC = "بلاغ لاختبار الخانات";
let unitId = "";
let orgA = "";

test.describe.configure({ mode: "serial" });

async function pageFor(
  browser: Browser,
  baseURL: string | undefined,
  role: RoleKey | null,
  org: "a" | "b" = "a",
) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  if (role) await signIn(page, email(role, org));
  return page;
}

async function cleanUp() {
  await pool.query(`DELETE FROM "MaintenanceRequest" WHERE description LIKE $1`, [`${DESC}%`]);
  if (unitId) {
    await pool.query(`UPDATE "Unit" SET "maintenanceToken" = NULL WHERE id = $1`, [unitId]);
  }
  // Back to the seed's mapping: cleaning becomes "أخرى".
  if (orgA) {
    await pool.query(
      `INSERT INTO "TenantTile" (id, "organizationId", category, "jobTypeId", "updatedAt")
       SELECT $2, $1, 'CLEANING', id, now() FROM "JobType" WHERE "organizationId" = $1 AND name = 'أخرى'
       ON CONFLICT ("organizationId", category) DO UPDATE SET "jobTypeId" = EXCLUDED."jobTypeId"`,
      [orgA, `${P}-clean`],
    );
  }
}

test.beforeAll(async () => {
  const ref = await one<{ unit: string; org: string }>(
    `SELECT u.id AS unit, a."organizationId" AS org FROM "Unit" u JOIN "Asset" a ON a.id = u."assetId"
      WHERE a.code = 'A-BLD-001' ORDER BY u.code DESC LIMIT 1`,
  );
  unitId = ref.unit;
  orgA = ref.org;
  await cleanUp();
  await pool.query(`UPDATE "Unit" SET "maintenanceToken" = $2 WHERE id = $1`, [unitId, TOKEN]);
});
test.afterAll(cleanUp);

const send = (request: import("@playwright/test").APIRequestContext, category: string, n: number) =>
  request.post(`/api/public/maintenance/${TOKEN}`, {
    multipart: { category, description: `${DESC} ${n}`, phone: "0551234567" },
    headers: { "x-forwarded-for": freshIp() },
  });

test("the manager hides a tile; tenants no longer see it and cannot send it", async ({
  browser,
  baseURL,
  request,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto("/maintenance");
  const form = manager.getByTestId("tenant-tiles-form");
  await expect(form.getByTestId("tile-row")).toHaveCount(6);
  await form
    .locator('[data-testid="tile-row"][data-category="CLEANING"] select')
    .selectOption({ value: "" });
  await form.getByTestId("tiles-save").click();
  await expect(form.getByTestId("tiles-saved")).toBeVisible();
  const left = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "TenantTile" WHERE "organizationId" = $1 AND category = 'CLEANING'`,
    [orgA],
  );
  expect(left.n).toBe(0);
  await manager.context().close();

  const tenant = await pageFor(browser, baseURL, null);
  await tenant.goto(`/m/${TOKEN}`);
  await expect(tenant.getByTestId("tenant-tile")).toHaveCount(5);
  await expect(tenant.locator('[data-testid="tenant-tile"][data-category="CLEANING"]')).toHaveCount(
    0,
  );
  await tenant.context().close();

  const hidden = await send(request, "CLEANING", 0);
  expect(hidden.status()).toBe(400);
  expect((await hidden.json()).fieldErrors).toEqual({ category: "required" });
  const unknown = await send(request, "GARDEN", 0);
  expect(unknown.status()).toBe(400);
});

test("ticket numbers count up per company and do not change afterwards", async ({ request }) => {
  const year = new Date(Date.now() + 3 * 3600 * 1000).getUTCFullYear();
  const first = await send(request, "PLUMBING", 1);
  const second = await send(request, "ELECTRICAL", 2);
  expect(first.status()).toBe(201);
  const a = (await first.json()).ticketNumber as string;
  const b = (await second.json()).ticketNumber as string;
  expect(a).toMatch(new RegExp(`^MT-${year}-\\d{4}$`));
  expect(Number(b.slice(-4))).toBe(Number(a.slice(-4)) + 1);

  // Company B's numbers run on their own.
  const orgB = await one<{ id: string; job: string; asset: string }>(
    `SELECT a."organizationId" AS id, j.id AS job, a.id AS asset FROM "Asset" a
       JOIN "JobType" j ON j."organizationId" = a."organizationId"
      WHERE a."organizationId" <> $1 ORDER BY a.code LIMIT 1`,
    [orgA],
  );
  const before = await one<{ last: number | null }>(
    `SELECT max("last") AS last FROM "TicketCounter" WHERE "organizationId" = $1 AND year = $2`,
    [orgB.id, year],
  );
  const inserted = await one<{ ticketNumber: string }>(
    `INSERT INTO "MaintenanceRequest" (id, "organizationId", "assetId", "jobTypeId", source, status, description, "updatedAt")
     VALUES ($1, $2, $3, $4, 'STAFF', 'ACCEPTED', $5, now()) RETURNING "ticketNumber"`,
    [`${P}-b`, orgB.id, orgB.asset, orgB.job, `${DESC} b`],
  );
  expect(inserted.ticketNumber).toBe(
    `MT-${year}-${String((before.last ?? 0) + 1).padStart(4, "0")}`,
  );

  // A number cannot be changed once given.
  const changed = await one<{ ticketNumber: string }>(
    `UPDATE "MaintenanceRequest" SET "ticketNumber" = 'MT-1999-9999' WHERE description = $1
     RETURNING "ticketNumber"`,
    [`${DESC} 1`],
  );
  expect(changed.ticketNumber).toBe(a);
});

test("the wrong role and another company cannot change the mapping", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto("/maintenance");
  const fields = await formFields(manager, '[data-testid="tenant-tiles-form"]');
  await manager.context().close();
  const snapshot = async () =>
    (
      await pool.query(
        `SELECT category, "jobTypeId" FROM "TenantTile" WHERE "organizationId" = $1 ORDER BY category`,
        [orgA],
      )
    ).rows;
  const before = await snapshot();
  const cleared = { ...fields, PLUMBING: "" };

  for (const role of ["agent", "finance", "owner", "reviewer"] as const) {
    const page = await pageFor(browser, baseURL, role);
    const uid = await userId(email(role));
    const denied = await deniedCount(uid, "action:saveTileMapping");
    await postAction(page.request, "/settings", cleared, baseURL!);
    expect(await deniedCount(uid, "action:saveTileMapping"), role).toBe(denied + 1);
    await page.context().close();
  }
  expect(await snapshot()).toEqual(before);

  // Company B's manager may change only company B's tiles, and only to its
  // own job types: company A's job type id is refused and logged.
  const managerB = await pageFor(browser, baseURL, "manager", "b");
  await managerB.goto("/maintenance");
  const bFields = await formFields(managerB, '[data-testid="tenant-tiles-form"]');
  const uid = await userId(email("manager", "b"));
  const denied = await deniedCount(uid, "action:saveTileMapping");
  await postAction(managerB.request, "/settings", { ...bFields, OTHER: fields.PLUMBING }, baseURL!);
  expect(await deniedCount(uid, "action:saveTileMapping")).toBe(denied + 1);
  await managerB.context().close();
  expect(await snapshot()).toEqual(before);
  const bOther = await one<{ jobTypeId: string }>(
    `SELECT t."jobTypeId" FROM "TenantTile" t JOIN "user" u ON u."organizationId" = t."organizationId"
      WHERE u.email = $1 AND t.category = 'OTHER'`,
    [email("manager", "b")],
  );
  expect(bOther.jobTypeId).toBe(bFields.OTHER);
});
