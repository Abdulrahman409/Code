import type { Browser } from "@playwright/test";
import {
  assetId,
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
 * Phase 7 step 4: classification. Every approved asset gets a status and a
 * proposed action from the rules table, ranked by value at risk. The
 * administrator edits the rules; other roles and other organizations are
 * refused, also when the action is called directly. Rules made here are
 * named "e2e-..." and removed afterwards.
 */

test.describe.configure({ mode: "serial" });

let landA = "";
let savedStatus = "";
let orgA = "";

const clean = () => pool.query(`DELETE FROM "ClassificationRule" WHERE name LIKE 'e2e-%'`);
const e2eRules = (org: string) =>
  pool
    .query<{ name: string; status: string; active: boolean }>(
      `SELECT name, status::text, active FROM "ClassificationRule"
        WHERE "organizationId" = $1 AND name LIKE 'e2e-%' ORDER BY name`,
      [org],
    )
    .then((r) => r.rows);

async function as(browser: Browser, baseURL: string, role: RoleKey, org: "a" | "b" = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org));
  return page;
}

test.beforeAll(async () => {
  landA = await assetId("A-LND-001");
  savedStatus = (
    await one<{ reviewStatus: string }>(`SELECT "reviewStatus" FROM "Asset" WHERE id = $1`, [landA])
  ).reviewStatus;
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE id = $1`, [landA]);
  orgA = (
    await one<{ organizationId: string }>(`SELECT "organizationId" FROM "Asset" WHERE id = $1`, [
      landA,
    ])
  ).organizationId;
  await clean();
});

test.afterAll(async () => {
  await clean();
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = $2::"ReviewStatus" WHERE id = $1`, [
    landA,
    savedStatus,
  ]);
});

test("the manager sees every approved asset classified and ranked", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/classification");
  await expect(page.getByTestId("page-classification")).toBeVisible();
  await expect(page.getByTestId("no-rules")).toHaveCount(0);

  const rows = page.getByTestId("classified-asset");
  expect(await rows.count()).toBeGreaterThan(0);
  // The starting rules end with a catch-all, so nothing is left unclassified.
  await expect(page.locator('[data-testid="classified-asset"][data-status="NONE"]')).toHaveCount(0);
  await expect(page.getByTestId("unclassified-note")).toHaveCount(0);
  await expect(page.locator('[data-testid="classified-asset"][data-code^="B-"]')).toHaveCount(0);

  const land = page.locator('[data-testid="classified-asset"][data-code="A-LND-001"]');
  await expect(land).toHaveAttribute("data-status", "UNDEVELOPED_LAND");

  await page.goto(`/assets/${landA}`);
  await expect(page.getByTestId("asset-classification")).toContainText("أرض غير مطورة");
  await page.context().close();
});

test("the administrator adds a rule, and the page follows it; then switches it off", async ({
  page,
  browser,
  baseURL,
}) => {
  await signIn(page, email("admin"));
  await page.goto("/settings");
  await expect(page.getByTestId("rules-table")).toBeVisible();
  const before = await page.getByTestId("rule-row").count();

  const form = page.getByTestId("rule-form");
  await form.locator('input[name="priority"]').fill("1");
  await form.locator('input[name="name"]').fill("e2e-land-disputed");
  await form.locator('select[name="check"]').selectOption("ASSET_TYPE");
  await form.locator('select[name="assetType"]').selectOption("LAND");
  await form.locator('select[name="status"]').selectOption("DISPUTED");
  await form.locator('input[name="proposedAction"]').fill("إحالة إلى الإدارة القانونية");
  await form.locator('input[name="effectiveFrom"]').fill("2026-01-01");
  await page.getByTestId("rule-save").click();
  await expect(page.getByTestId("rule-saved")).toBeVisible();
  await expect(page.getByTestId("rule-row")).toHaveCount(before + 1);
  await expect(page.getByTestId("rule-row").first()).toHaveAttribute("data-priority", "1");
  expect(await e2eRules(orgA)).toEqual([
    { name: "e2e-land-disputed", status: "DISPUTED", active: true },
  ]);

  // Tried first, so the land plot is now disputed.
  const manager = await as(browser, baseURL!, "manager");
  await manager.goto("/classification");
  await expect(
    manager.locator('[data-testid="classified-asset"][data-code="A-LND-001"]'),
  ).toHaveAttribute("data-status", "DISPUTED");

  // Switched off, the plot falls back to the starting rules.
  await page.goto("/settings");
  await page.getByTestId("rule-row").first().getByTestId("rule-edit").click();
  await expect(form.locator('input[name="name"]')).toHaveValue("e2e-land-disputed");
  await form.locator('input[name="active"]').uncheck();
  await page.getByTestId("rule-save").click();
  await expect
    .poll(() => e2eRules(orgA))
    .toEqual([{ name: "e2e-land-disputed", status: "DISPUTED", active: false }]);
  await manager.goto("/classification");
  await expect(
    manager.locator('[data-testid="classified-asset"][data-code="A-LND-001"]'),
  ).toHaveAttribute("data-status", "UNDEVELOPED_LAND");
  await manager.context().close();
});

test("other roles cannot see classification or change rules", async ({ browser, baseURL }) => {
  const admin = await as(browser, baseURL!, "admin");
  await admin.goto("/settings");
  const fields = {
    ...(await formFields(admin, '[data-testid="rule-form"]')),
    priority: "2",
    name: "e2e-intruder",
    check: "ANY",
    status: "VACANT",
    proposedAction: "x",
    effectiveFrom: "2026-01-01",
    active: "on",
  };
  await admin.context().close();

  // The manager may change this too (decided 20 December 2026): settings-roles.spec.
  for (const role of ["reviewer", "agent", "owner", "finance"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:saveClassificationRule");
    await postAction(page.request, "/settings", fields, baseURL!);
    expect(await deniedCount(uid, "action:saveClassificationRule")).toBe(before + 1);
    await page.context().close();
  }

  for (const role of ["agent", "reviewer", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "page:classification");
    await page.goto("/classification");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    expect(await deniedCount(uid, "page:classification")).toBe(before + 1);
    if (role === "agent") {
      // The agent is assigned this plot and sees the asset, but not its classification.
      await page.goto(`/assets/${landA}`);
      await expect(page.getByTestId("page-asset")).toBeVisible();
      await expect(page.getByTestId("asset-classification")).toHaveCount(0);
    }
    await page.context().close();
  }

  expect((await e2eRules(orgA)).map((r) => r.name)).toEqual(["e2e-land-disputed"]);
});

test("organization B cannot edit A's rules or see A's assets", async ({ browser, baseURL }) => {
  const { id } = await one<{ id: string }>(
    `SELECT id FROM "ClassificationRule" WHERE "organizationId" = $1 AND name = 'e2e-land-disputed'`,
    [orgA],
  );
  const other = await as(browser, baseURL!, "admin", "b");
  await other.goto("/settings");
  const fields = {
    ...(await formFields(other, '[data-testid="rule-form"]')),
    ruleId: id,
    priority: "1",
    name: "e2e-taken-over",
    check: "ANY",
    status: "VACANT",
    proposedAction: "x",
    effectiveFrom: "2026-01-01",
    active: "on",
  };
  await postAction(other.request, "/settings", fields, baseURL!);
  await other.context().close();
  expect(await e2eRules(orgA)).toEqual([
    { name: "e2e-land-disputed", status: "DISPUTED", active: false },
  ]);

  const managerB = await as(browser, baseURL!, "manager", "b");
  await managerB.goto("/classification");
  await expect(managerB.getByTestId("page-classification")).toBeVisible();
  await expect(managerB.locator('[data-testid="classified-asset"][data-code^="A-"]')).toHaveCount(
    0,
  );
  await managerB.context().close();
});
