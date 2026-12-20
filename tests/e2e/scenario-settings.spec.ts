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
 * After-pilot item 7 step 1: the administrator keeps the scenario settings
 * (discount rate and period) with effective dates. Other roles and other
 * organizations are refused, also when the action is called directly. Uses
 * dates in 2099 so the starting values stay in force.
 */

test.describe.configure({ mode: "serial" });

const clean = () =>
  pool.query(`DELETE FROM "ScenarioSetting" WHERE "effectiveFrom" >= DATE '2099-01-01'`);
const rows = (org: string) =>
  pool
    .query<{ key: string; value: string; note: string | null }>(
      `SELECT key::text, value::text, note FROM "ScenarioSetting"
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

test("the administrator sees 8% over 5 years and adds a future rate", async ({ page }) => {
  await signIn(page, email("admin"));
  await page.goto("/settings");
  const current = page.getByTestId("scenario-setting-current");
  await expect(current).toHaveCount(2);
  await expect(
    page.locator('[data-testid="scenario-setting-current"][data-key="DISCOUNT_RATE_PERCENT"]'),
  ).toContainText("8");
  await expect(
    page.locator('[data-testid="scenario-setting-current"][data-key="HORIZON_YEARS"]'),
  ).toContainText("5");

  const form = page.getByTestId("scenario-setting-form");
  // A rate above 100% is refused.
  await form.locator('input[name="value"]').fill("150");
  await form.locator('input[name="effectiveFrom"]').fill("2099-01-01");
  await page.getByTestId("scenario-setting-save").click();
  await expect(form.getByRole("alert").first()).toBeVisible();
  expect(await rows(orgA)).toEqual([]);

  await form.locator('input[name="value"]').fill("9.5");
  await page.getByTestId("scenario-setting-save").click();
  await expect(page.getByTestId("scenario-setting-saved")).toBeVisible();
  await expect
    .poll(() => rows(orgA))
    .toEqual([{ key: "DISCOUNT_RATE_PERCENT", value: "9.5000", note: null }]);

  const upcoming = page.locator(
    '[data-testid="scenario-setting-history-row"][data-standing="upcoming"]',
  );
  await expect(upcoming).toHaveCount(1);
  await expect(upcoming).toContainText("9.5");
});

test("other roles and other organizations cannot change scenario settings", async ({
  browser,
  baseURL,
}) => {
  const admin = await as(browser, baseURL!, "admin");
  await admin.goto("/settings");
  const fields = {
    ...(await formFields(admin, '[data-testid="scenario-setting-form"]')),
    key: "HORIZON_YEARS",
    value: "7",
    effectiveFrom: "2099-02-01",
    note: "",
  };
  await admin.context().close();

  // The manager may change this too (decided 20 December 2026): settings-roles.spec.
  for (const role of ["reviewer", "agent", "owner", "finance"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:saveScenarioSetting");
    await postAction(page.request, "/settings", fields, baseURL!);
    expect(await deniedCount(uid, "action:saveScenarioSetting")).toBe(before + 1);
    await page.context().close();
  }
  expect((await rows(orgA)).map((r) => r.key)).toEqual(["DISCOUNT_RATE_PERCENT"]);

  // Organization B's administrator writes only into organization B.
  const other = await as(browser, baseURL!, "admin", "b");
  await postAction(other.request, "/settings", fields, baseURL!);
  await other.context().close();
  expect((await rows(orgA)).map((r) => r.key)).toEqual(["DISCOUNT_RATE_PERCENT"]);
});
