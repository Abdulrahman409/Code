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
 * Phase 6 step 3: the AI reading threshold (a settings table, admin only) and
 * each owner's AI reading consent (portfolio manager only). Wrong roles and
 * other organizations are refused, also when the actions are called directly.
 */

test.describe.configure({ mode: "serial" });

let ownerId = "";
let orgId = "";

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

async function threshold() {
  return Number(
    (
      await one<{ value: string }>(
        `SELECT value FROM "Setting" WHERE "organizationId" = $1 AND key = 'AI_LOW_CONFIDENCE_THRESHOLD'`,
        [orgId],
      )
    ).value,
  );
}

async function consent() {
  return one<{
    aiReadingConsent: boolean;
    aiConsentDate: Date | null;
    aiConsentRecordedById: string | null;
  }>(
    `SELECT "aiReadingConsent", "aiConsentDate", "aiConsentRecordedById" FROM "Owner" WHERE id = $1`,
    [ownerId],
  );
}

test.beforeAll(async () => {
  orgId = (
    await one<{ organizationId: string }>(`SELECT "organizationId" FROM "user" WHERE email = $1`, [
      email("manager"),
    ])
  ).organizationId;
  ownerId = (
    await one<{ id: string }>(
      `SELECT id FROM "Owner" WHERE "organizationId" = $1 ORDER BY name LIMIT 1`,
      [orgId],
    )
  ).id;
  await pool.query(
    `UPDATE "Owner" SET "aiReadingConsent" = false, "aiConsentDate" = NULL, "aiConsentRecordedById" = NULL WHERE id = $1`,
    [ownerId],
  );
  await pool.query(
    `UPDATE "Setting" SET value = 0.80 WHERE "organizationId" = $1 AND key = 'AI_LOW_CONFIDENCE_THRESHOLD'`,
    [orgId],
  );
});

test.afterAll(async () => {
  await pool.query(
    `UPDATE "Setting" SET value = 0.80 WHERE "organizationId" = $1 AND key = 'AI_LOW_CONFIDENCE_THRESHOLD'`,
    [orgId],
  );
  await pool.query(
    `UPDATE "Owner" SET "aiReadingConsent" = false, "aiConsentDate" = NULL, "aiConsentRecordedById" = NULL WHERE id = $1`,
    [ownerId],
  );
});

test("the administrator sees and changes the threshold", async ({ page }) => {
  await signIn(page, email("admin"));
  await page.goto("/settings");
  await expect(page.locator('input[name="percent"]')).toHaveValue("80");
  await page.locator('input[name="percent"]').fill("85");
  await page.getByTestId("threshold-save").click();
  await expect(page.getByTestId("threshold-saved")).toBeVisible();
  expect(await threshold()).toBe(0.85);

  await page.locator('input[name="percent"]').fill("0");
  await page.getByTestId("threshold-save").click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  expect(await threshold()).toBe(0.85);
});

test("only the administrator can change the threshold", async ({ browser, baseURL }) => {
  const admin = await as(browser, baseURL!, "admin");
  await admin.goto("/settings");
  const fields = { ...(await formFields(admin, '[data-testid="threshold-form"]')), percent: "10" };
  await admin.context().close();

  for (const role of ["manager", "reviewer", "agent"] as const) {
    const page = await as(browser, baseURL!, role);
    await page.goto("/settings");
    if (role === "manager") {
      // The manager sees the threshold but cannot change it.
      await expect(page.getByTestId("threshold-value")).toBeVisible();
      await expect(page.getByTestId("threshold-form")).toHaveCount(0);
    } else {
      await expect(page.getByTestId("access-denied")).toBeVisible();
    }
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:updateAiThreshold");
    await postAction(page.request, "/settings", fields, baseURL!);
    expect(await deniedCount(uid, "action:updateAiThreshold")).toBe(before + 1);
    await page.context().close();
  }
  expect(await threshold()).toBe(0.85);

  // Organization B's administrator changes only organization B.
  const other = await as(browser, baseURL!, "admin", "b");
  await postAction(other.request, "/settings", fields, baseURL!);
  await other.context().close();
  expect(await threshold()).toBe(0.85);
});

test("the manager records and withdraws an owner's consent", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto("/assets");
  await page.getByTestId("nav-owners").click();
  const row = page.locator(`[data-testid="owner-row"]`).first();
  await expect(row.getByTestId("consent-status")).toHaveText("غير موافق");
  await row.getByTestId("change-consent").click();
  await page.getByTestId("consent-on").check();
  await page.locator('input[name="consentDate"]').fill("2026-12-10");
  await page.getByTestId("consent-save").click();
  await page.waitForURL("**/owners");
  await expect(
    page.locator(`[data-testid="owner-row"]`).first().getByTestId("consent-status"),
  ).toHaveText("موافق");

  const on = await consent();
  expect(on.aiReadingConsent).toBe(true);
  expect(on.aiConsentDate?.toISOString().slice(0, 10)).toBe("2026-12-10");
  expect(on.aiConsentRecordedById).toBe(await userId(email("manager")));

  await page.goto(`/owners/${ownerId}/consent`);
  await page.getByTestId("consent-off").check();
  await page.getByTestId("consent-save").click();
  await page.waitForURL("**/owners");
  const off = await consent();
  expect(off.aiReadingConsent).toBe(false);
  expect(off.aiConsentDate).toBeNull();

  const audit = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "AuditLog" WHERE entity = 'Owner' AND "entityId" = $1`,
    [ownerId],
  );
  expect(Number(audit.n)).toBeGreaterThanOrEqual(2);
});

test("other roles and other organizations cannot record consent", async ({ browser, baseURL }) => {
  const manager = await as(browser, baseURL!, "manager");
  await manager.goto(`/owners/${ownerId}/consent`);
  await manager.getByTestId("consent-on").check();
  const fields = await formFields(manager, '[data-testid="consent-form"]');
  fields.consent = "on";
  await manager.context().close();

  for (const role of ["agent", "reviewer", "owner", "finance", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    await page.goto("/owners");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:recordAiConsent");
    await postAction(page.request, `/owners/${ownerId}/consent`, fields, baseURL!);
    expect(await deniedCount(uid, "action:recordAiConsent")).toBe(before + 1);
    await page.context().close();
  }

  const other = await as(browser, baseURL!, "manager", "b");
  await other.goto(`/owners/${ownerId}/consent`);
  await expect(other.getByTestId("consent-form")).toHaveCount(0);
  const uid = await userId(email("manager", "b"));
  const before = await deniedCount(uid, "action:recordAiConsent");
  await postAction(other.request, `/owners/${ownerId}/consent`, fields, baseURL!);
  expect(await deniedCount(uid, "action:recordAiConsent")).toBe(before + 1);
  await other.context().close();

  expect((await consent()).aiReadingConsent).toBe(false);
});
