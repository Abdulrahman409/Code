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
 * After-pilot item 6 step 1: the administrator keeps the decline alert
 * thresholds with effective dates. Other roles and other organizations are
 * refused, also when the action is called directly. Uses dates in 2099 so the
 * starting values stay in force.
 */

test.describe.configure({ mode: "serial" });

const clean = () =>
  pool.query(`DELETE FROM "DeclineThreshold" WHERE "effectiveFrom" >= DATE '2099-01-01'`);
const rows = (org: string) =>
  pool
    .query<{ key: string; value: string; note: string | null }>(
      `SELECT key::text, value::text, note FROM "DeclineThreshold"
        WHERE "organizationId" = $1 AND "effectiveFrom" >= DATE '2099-01-01'`,
      [org],
    )
    .then((r) => r.rows);

let orgA = "";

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
  orgA = (
    await one<{ organizationId: string }>(`SELECT "organizationId" FROM "user" WHERE email = $1`, [
      email("admin"),
    ])
  ).organizationId;
  await clean();
});
test.afterAll(clean);

test("the administrator sees the starting thresholds and adds a future one", async ({ page }) => {
  await signIn(page, email("admin"));
  await page.goto("/settings");
  const current = page.getByTestId("decline-current");
  await expect(current).toHaveCount(5);
  await expect(
    page.locator('[data-testid="decline-current"][data-key="ARREARS_RISE_MIN_SAR"]'),
  ).toContainText("1,000");
  await expect(
    page.locator('[data-testid="decline-current"][data-key="COLLECTION_RATE_POINTS"]'),
  ).toContainText("10");

  const form = page.getByTestId("decline-form");
  // A percentage above 100 is refused.
  await form.locator('input[name="value"]').fill("150");
  await form.locator('input[name="effectiveFrom"]').fill("2099-01-01");
  await page.getByTestId("decline-save").click();
  await expect(form.getByRole("alert").first()).toBeVisible();
  expect(await rows(orgA)).toEqual([]);

  await form.locator('input[name="value"]').fill("15");
  await page.getByTestId("decline-save").click();
  await expect(page.getByTestId("decline-saved")).toBeVisible();
  await expect
    .poll(() => rows(orgA))
    .toEqual([{ key: "COLLECTION_RATE_POINTS", value: "15.0000", note: null }]);

  // Saving the same threshold and date again corrects it.
  await form.locator('input[name="value"]').fill("12.5");
  await form.locator('input[name="effectiveFrom"]').fill("2099-01-01");
  await form.locator('input[name="note"]').fill("تصحيح");
  await page.getByTestId("decline-save").click();
  await expect
    .poll(() => rows(orgA))
    .toEqual([{ key: "COLLECTION_RATE_POINTS", value: "12.5000", note: "تصحيح" }]);

  const upcoming = page.locator('[data-testid="decline-history-row"][data-standing="upcoming"]');
  await expect(upcoming).toHaveCount(1);
  await expect(upcoming).toContainText("12.5");
  // Not in force yet: today's value is still the starting one.
  await expect(
    page.locator('[data-testid="decline-current"][data-key="COLLECTION_RATE_POINTS"]'),
  ).not.toContainText("12.5");
});

test("other roles and other organizations cannot change decline thresholds", async ({
  browser,
  baseURL,
}) => {
  const admin = await as(browser, baseURL!, "admin");
  await admin.goto("/settings");
  const fields = {
    ...(await formFields(admin, '[data-testid="decline-form"]')),
    key: "ARREARS_RISE_MIN_SAR",
    value: "1",
    effectiveFrom: "2099-02-01",
    note: "",
  };
  await admin.context().close();

  // The manager may change this too (decided 20 December 2026): settings-roles.spec.
  for (const role of ["reviewer", "agent", "owner", "finance"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:saveDeclineThreshold");
    await postAction(page.request, "/settings", fields, baseURL!);
    expect(await deniedCount(uid, "action:saveDeclineThreshold")).toBe(before + 1);
    await page.context().close();
  }
  expect((await rows(orgA)).map((r) => r.key)).toEqual(["COLLECTION_RATE_POINTS"]);

  // Organization B's administrator writes only into organization B.
  const other = await as(browser, baseURL!, "admin", "b");
  await postAction(other.request, "/settings", fields, baseURL!);
  await other.context().close();
  expect((await rows(orgA)).map((r) => r.key)).toEqual(["COLLECTION_RATE_POINTS"]);
});
