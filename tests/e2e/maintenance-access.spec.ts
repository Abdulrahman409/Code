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
 * Who sees maintenance (after-pilot item 1, step 4), from the "done when":
 * - Owners see only their own properties' requests: another owner's request
 *   and its photo are refused; the manager sees it.
 * - Owners and finance read requests but cannot raise or move them; direct
 *   calls are refused and logged.
 *
 * All test data is invented.
 */

const P = "e2e-mnt-acc";
const MINE = `${P}-mine`;
const OTHER = `${P}-other`;

test.describe.configure({ mode: "serial" });

async function pageFor(browser: Browser, baseURL: string | undefined, role: RoleKey) {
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
  await pool.query(`DELETE FROM "Attachment" WHERE id LIKE $1`, [`${P}%`]);
  await pool.query(`DELETE FROM "MaintenanceRequest" WHERE id LIKE $1`, [`${P}%`]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [`${P}-asset`]);
  await pool.query(`DELETE FROM "Owner" WHERE id = $1`, [`${P}-owner`]);
}

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; asset: string; job: string }>(
    `SELECT a."organizationId" AS org, a.id AS asset, j.id AS job
       FROM "Asset" a JOIN "JobType" j ON j."organizationId" = a."organizationId"
      WHERE a.code = 'A-BLD-001' AND j.name = 'سباكة'`,
  );
  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, 'مالك آخر للاختبار', now())`,
    [`${P}-owner`, ref.org],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, 'A-E2E-MNT-OTHER', 'BUILDING', 'APPROVED', now())`,
    [`${P}-asset`, ref.org, `${P}-owner`],
  );
  const add = (id: string, asset: string) =>
    pool.query(
      `INSERT INTO "MaintenanceRequest" (id, "organizationId", "assetId", "jobTypeId", source, status, description, "acceptedAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 'STAFF', 'ACCEPTED', 'طلب للاختبار', now(), now())`,
      [id, ref.org, asset, ref.job],
    );
  await add(MINE, ref.asset);
  await add(OTHER, `${P}-asset`);
  await pool.query(
    `INSERT INTO "Attachment" (id, "organizationId", "assetId", "maintenanceRequestId", kind, "storageKey", "fileName", "mimeType", "sizeBytes", "checksumSha256")
     VALUES ($1, $2, $3, $4, 'MAINTENANCE_PHOTO', $5, 'photo-1.png', 'image/png', 1, 'x')`,
    [`${P}-photo`, ref.org, `${P}-asset`, OTHER, `${P}/none.png`],
  );
});
test.afterAll(cleanUp);

const row = (id: string) => `[data-testid="request-row"][data-id="${id}"]`;

test("owners see only their own properties' requests; the manager sees all", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto("/maintenance");
  await expect(manager.locator(row(OTHER))).toBeVisible();
  await manager.goto(`/maintenance/${OTHER}`);
  await expect(manager.getByTestId("page-request")).toBeVisible();
  await manager.context().close();

  for (const role of ["owner", "agent"] as const) {
    const page = await pageFor(browser, baseURL, role);
    const uid = await userId(email(role));
    await page.goto("/maintenance");
    await expect(page.getByTestId("page-maintenance")).toBeVisible();
    await expect(page.locator(row(MINE)), role).toBeVisible();
    await expect(page.locator(row(OTHER)), role).toHaveCount(0);

    const before = await deniedCount(uid, "page:maintenanceRequest");
    await page.goto(`/maintenance/${OTHER}`);
    await expect(page.getByTestId("access-denied"), role).toBeVisible();
    expect(await deniedCount(uid, "page:maintenanceRequest"), role).toBe(before + 1);
    expect((await page.request.get(`/api/attachments/${P}-photo`)).status(), role).toBe(403);
    await page.context().close();
  }
});

test("owners and finance read requests but cannot raise or move them", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["owner", "finance"] as const) {
    const page = await pageFor(browser, baseURL, role);
    const uid = await userId(email(role));
    await page.goto("/maintenance");
    await expect(page.locator(row(MINE)), role).toBeVisible();
    await expect(page.getByTestId("request-new"), role).toHaveCount(0);

    await page.goto(`/maintenance/${MINE}`);
    await expect(page.getByTestId("page-request"), role).toHaveAttribute("data-status", "ACCEPTED");
    for (const id of ["order-form", "cancel-start", "accept-submit", "visit-form", "done-form"]) {
      await expect(page.getByTestId(id), `${role} ${id}`).toHaveCount(0);
    }

    const create = await deniedCount(uid, "route:maintenance.create");
    const res = await page.request.post("/api/maintenance", {
      multipart: { assetId: "x", jobTypeId: "x", description: "طلب للاختبار" },
    });
    expect(res.status(), role).toBe(403);
    expect(await deniedCount(uid, "route:maintenance.create"), role).toBe(create + 1);

    const cancel = await deniedCount(uid, "route:maintenance.cancel");
    const res2 = await page.request.post(`/api/maintenance/${MINE}/cancel`, {
      multipart: { reason: "للاختبار" },
    });
    expect(res2.status(), role).toBe(403);
    expect(await deniedCount(uid, "route:maintenance.cancel"), role).toBe(cancel + 1);
    await page.context().close();
  }
  const status = await one<{ status: string }>(
    `SELECT status::text FROM "MaintenanceRequest" WHERE id = $1`,
    [MINE],
  );
  expect(status.status).toBe("ACCEPTED");
});
