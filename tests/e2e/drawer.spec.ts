import type { Browser } from "@playwright/test";
import {
  assetId,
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
 * Design gaps D16: clicking a record in a list opens its read-only summary in
 * a 520 px drawer from the inline-end edge. The list keeps its filters; back,
 * Esc and the close button shut the drawer; "open the full page" goes to the
 * record. The drawer address opened directly shows the same summary as a
 * page. Access is checked on the server like the full page, and refusals are
 * logged.
 */

async function pageFor(
  browser: Browser,
  baseURL: string | undefined,
  role: RoleKey,
  org: "a" | "b" = "a",
) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    viewport: { width: 1366, height: 768 },
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org));
  return page;
}

test("an asset row opens its summary in the drawer over the filtered list", async ({
  browser,
  baseURL,
}) => {
  const id = await assetId("A-BLD-001");
  const page = await pageFor(browser, baseURL, "manager");
  await page.goto("/assets?city=riyadh");
  await page.locator('[data-testid="asset-row"]', { hasText: "A-BLD-001" }).click();

  const drawer = page.getByTestId("drawer");
  await expect(drawer).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/peek/asset/${id}$`));
  await expect(drawer.getByTestId("peek-title")).toContainText("A-BLD-001");
  await expect(drawer.getByTestId("peek-title")).toContainText("عمارة العليا A");
  await expect(drawer.getByTestId("peek-units")).toContainText("من");
  await expect(drawer.getByTestId("peek-activity")).toBeVisible();
  // The list stays behind the drawer, 520 px wide, on the left in Arabic.
  await expect(page.getByTestId("tree-asset").first()).toBeAttached();
  const dialog = drawer.getByRole("dialog");
  await expect.poll(async () => Math.round((await dialog.boundingBox())!.x)).toBe(0);
  expect(Math.round((await dialog.boundingBox())!.width)).toBe(520);

  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  await expect(page).toHaveURL(/\/assets\?city=riyadh$/);

  // The close button and the back button close it too.
  await page.locator('[data-testid="asset-row"]', { hasText: "A-BLD-001" }).click();
  await page.getByTestId("drawer-close").click();
  await expect(drawer).toHaveCount(0);
  await page.locator('[data-testid="asset-row"]', { hasText: "A-BLD-001" }).click();
  await expect(drawer).toBeVisible();
  await page.goBack();
  await expect(drawer).toHaveCount(0);
  await expect(page).toHaveURL(/\/assets\?city=riyadh$/);

  // "Open the full page" goes to the asset and the drawer is gone.
  await page.locator('[data-testid="asset-row"]', { hasText: "A-BLD-001" }).click();
  await drawer.getByTestId("peek-open").click();
  await expect(page.getByTestId("page-asset")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/assets/${id}$`));
  await expect(page.getByTestId("drawer")).toHaveCount(0);

  // Opened directly, the address shows the summary as a page.
  await page.goto(`/peek/asset/${id}`);
  await expect(page.getByTestId("page-peek").getByTestId("peek-title")).toContainText("A-BLD-001");
  await expect(page.getByTestId("drawer")).toHaveCount(0);
  await page.context().close();
});

test("the asset summary is refused to the wrong role and to another company, and logged", async ({
  browser,
  baseURL,
}) => {
  const id = await assetId("A-BLD-001");
  const admin = await pageFor(browser, baseURL, "admin");
  const adminId = await userId(email("admin"));
  const adminBefore = await deniedCount(adminId, "page:peek-asset");
  await admin.goto(`/peek/asset/${id}`);
  await expect(admin.getByTestId("access-denied")).toBeVisible();
  await expect(admin.getByTestId("peek")).toHaveCount(0);
  expect(await deniedCount(adminId, "page:peek-asset")).toBe(adminBefore + 1);
  await admin.context().close();

  const other = await pageFor(browser, baseURL, "manager", "b");
  const otherId = await userId(email("manager", "b"));
  const before = await deniedCount(otherId, "page:peek-asset");
  await other.goto(`/peek/asset/${id}`);
  await expect(other.getByTestId("access-denied")).toBeVisible();
  await expect(other.getByTestId("peek")).toHaveCount(0);
  expect(await deniedCount(otherId, "page:peek-asset")).toBe(before + 1);
  await other.goto("/peek/nothing/x");
  await expect(other.getByTestId("peek")).toHaveCount(0);
  await other.context().close();
});

/*
 * Lease, expense and maintenance request drawers. Invented test data on
 * A-BLD-001: one expense and one accepted request; the lease is the seed's
 * demo lease, which has two unpaid quarters and so sits in the arrears list.
 */
const P = "e2e-drw";
const EXPENSE = `${P}-exp`;
const REQUEST = `${P}-mnt`;

async function seedRecords() {
  await pool.query(`DELETE FROM "Expense" WHERE id = $1`, [EXPENSE]);
  await pool.query(`DELETE FROM "MaintenanceRequest" WHERE id = $1`, [REQUEST]);
  const ref = await one<{ org: string; asset: string; job: string; manager: string }>(
    `SELECT a."organizationId" AS org, a.id AS asset, j.id AS job, u.id AS manager
       FROM "Asset" a
       JOIN "JobType" j ON j."organizationId" = a."organizationId" AND j.name = 'سباكة'
       JOIN "user" u ON u.email = $1
      WHERE a.code = 'A-BLD-001'`,
    [email("manager")],
  );
  await pool.query(
    `INSERT INTO "Expense" (id, "organizationId", "assetId", type, date, amount, note, "createdById", "updatedAt")
     VALUES ($1, $2, $3, 'MAINTENANCE', current_date, 1234.50, 'مصروف لاختبار الدرج', $4, now())`,
    [EXPENSE, ref.org, ref.asset, ref.manager],
  );
  await pool.query(
    `INSERT INTO "MaintenanceRequest" (id, "organizationId", "assetId", "jobTypeId", source, status,
       description, "acceptedAt", "updatedAt")
     VALUES ($1, $2, $3, $4, 'STAFF', 'ACCEPTED', 'طلب لاختبار الدرج', now(), now())`,
    [REQUEST, ref.org, ref.asset, ref.job],
  );
  return ref;
}

async function demoLease() {
  return (
    await one<{ id: string }>(
      `SELECT l.id FROM "Lease" l JOIN "Unit" u ON u.id = l."unitId" JOIN "Asset" a ON a.id = u."assetId"
        WHERE a.code = 'A-BLD-001' AND l."tenantName" = 'مستأجر تجريبي'`,
    )
  ).id;
}

test.describe("lease, expense and request drawers", () => {
  test.describe.configure({ mode: "serial" });
  let asset = "";
  test.beforeAll(async () => {
    asset = (await seedRecords()).asset;
  });
  test.afterAll(async () => {
    await pool.query(`DELETE FROM "Expense" WHERE id = $1`, [EXPENSE]);
    await pool.query(`DELETE FROM "MaintenanceRequest" WHERE id = $1`, [REQUEST]);
  });

  test("each list opens its record's summary in the drawer", async ({ browser, baseURL }) => {
    const lease = await demoLease();
    const page = await pageFor(browser, baseURL, "manager");
    const drawer = page.getByTestId("drawer");

    // Lease, from the tenant name in the arrears list.
    await page.goto("/leases");
    await page
      .getByTestId("arrears-list")
      .locator(`a[data-peek][href$="/leases/${lease}"]`)
      .first()
      .click();
    await expect(drawer).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/peek/lease/${lease}$`));
    await expect(drawer.getByTestId("peek-title")).toContainText("A-BLD-001");
    await expect(drawer.getByTestId("peek-collected")).toBeVisible();
    await expect(drawer.getByTestId("peek-arrears")).toBeVisible();
    await expect(drawer.getByTestId("peek-case")).toBeVisible();
    await expect(drawer).toContainText("مستأجر تجريبي");
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL(/\/leases$/);

    // Expense, from the expenses panel on the asset page.
    await page.goto(`/assets/${asset}`);
    await page.locator(`[data-testid="expense-open"][href="/peek/expense/${EXPENSE}"]`).click();
    await expect(drawer).toBeVisible();
    await expect(drawer.getByTestId("peek-amount")).toContainText("1,234.50");
    await expect(drawer).toContainText("مصروف لاختبار الدرج");
    await expect(drawer.getByTestId("peek-activity")).toBeVisible();
    await drawer.getByTestId("peek-open").click();
    await expect(page.getByTestId("page-asset")).toBeVisible();
    await expect(page.getByTestId("drawer")).toHaveCount(0);

    // Maintenance request, from the maintenance list. No description or phone.
    await page.goto("/maintenance");
    await page.locator(`tr[data-id="${REQUEST}"] a[data-peek]`).last().click();
    await expect(drawer).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/peek/request/${REQUEST}$`));
    await expect(drawer.getByTestId("peek-title")).toHaveText("سباكة");
    await expect(drawer.getByTestId("peek-status")).toBeVisible();
    await expect(drawer).not.toContainText("طلب لاختبار الدرج");
    await drawer.getByTestId("drawer-close").click();
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL(/\/maintenance$/);
    await page.context().close();
  });

  test("each summary is refused to the wrong role and to another company, and logged", async ({
    browser,
    baseURL,
  }) => {
    const lease = await demoLease();
    const cases: [RoleKey, string, string][] = [
      ["admin", "lease", lease],
      ["reviewer", "expense", EXPENSE],
      ["agent", "expense", EXPENSE],
      ["reviewer", "request", REQUEST],
    ];
    for (const [role, kind, id] of cases) {
      const page = await pageFor(browser, baseURL, role);
      const uid = await userId(email(role));
      const before = await deniedCount(uid, `page:peek-${kind}`);
      await page.goto(`/peek/${kind}/${id}`);
      await expect(page.getByTestId("access-denied")).toBeVisible();
      await expect(page.getByTestId("peek")).toHaveCount(0);
      expect(await deniedCount(uid, `page:peek-${kind}`)).toBe(before + 1);
      await page.context().close();
    }

    const other = await pageFor(browser, baseURL, "manager", "b");
    const otherId = await userId(email("manager", "b"));
    for (const [kind, id] of [
      ["lease", lease],
      ["expense", EXPENSE],
      ["request", REQUEST],
    ]) {
      const before = await deniedCount(otherId, `page:peek-${kind}`);
      await other.goto(`/peek/${kind}/${id}`);
      await expect(other.getByTestId("access-denied")).toBeVisible();
      await expect(other.getByTestId("peek")).toHaveCount(0);
      expect(await deniedCount(otherId, `page:peek-${kind}`)).toBe(before + 1);
    }
    await other.context().close();
  });
});
