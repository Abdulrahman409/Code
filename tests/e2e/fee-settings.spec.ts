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
 * Phase 7 step 1: the administrator keeps fee parameters with effective
 * dates. Other roles and other organizations are refused, also when the
 * action is called directly. Uses priority category 88 and a future date, so
 * the seeded values and the asset form's category list are left alone.
 */

test.describe.configure({ mode: "serial" });

const clean = () => pool.query(`DELETE FROM "FeeParameter" WHERE "priorityCategory" = 88`);
const rows = (org: string) =>
  pool
    .query<{ value: string; note: string | null }>(
      `SELECT value::text, note FROM "FeeParameter" WHERE "organizationId" = $1 AND "priorityCategory" = 88`,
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

test("the administrator adds a future rate, corrects it, and sees it as upcoming", async ({
  page,
}) => {
  await signIn(page, email("admin"));
  await page.goto("/settings");
  await expect(page.locator('[data-testid="fee-current"][data-key="WHITE_LAND_RATE"]')).toHaveCount(
    5,
  );

  const form = page.getByTestId("fee-form");
  await form.locator('input[name="priorityCategory"]').fill("88");
  await form.locator('input[name="value"]').fill("150");
  await form.locator('input[name="effectiveFrom"]').fill("2099-01-01");
  await page.getByTestId("fee-save").click();
  await expect(form.getByRole("alert").first()).toBeVisible();
  expect(await rows(orgA)).toEqual([]);

  await form.locator('input[name="value"]').fill("3");
  await page.getByTestId("fee-save").click();
  await expect(page.getByTestId("fee-saved")).toBeVisible();
  expect((await rows(orgA)).map((r) => Number(r.value))).toEqual([3]);

  await form.locator('input[name="priorityCategory"]').fill("88");
  await form.locator('input[name="value"]').fill("3.5");
  await form.locator('input[name="effectiveFrom"]').fill("2099-01-01");
  await form.locator('input[name="note"]').fill("تصحيح");
  await page.getByTestId("fee-save").click();
  // The "saved" line from the first save is still showing, so wait for the stored value.
  await expect.poll(() => rows(orgA)).toEqual([{ value: "3.5000", note: "تصحيح" }]);

  const upcoming = page.locator('[data-testid="fee-history-row"][data-standing="upcoming"]');
  await expect(upcoming).toHaveCount(1);
  await expect(upcoming).toContainText("3.5");
  // Not in force yet, so not among today's values.
  await expect(page.locator('[data-testid="fee-current"][data-category="88"]')).toHaveCount(0);
});

test("other roles and other organizations cannot change fee parameters", async ({
  browser,
  baseURL,
}) => {
  const admin = await as(browser, baseURL!, "admin");
  await admin.goto("/settings");
  const fields = {
    ...(await formFields(admin, '[data-testid="fee-form"]')),
    key: "WHITE_LAND_RATE",
    priorityCategory: "88",
    value: "9",
    effectiveFrom: "2099-01-01",
    note: "",
  };
  await admin.context().close();

  for (const role of ["manager", "reviewer", "agent", "owner", "finance"] as const) {
    const page = await as(browser, baseURL!, role);
    await page.goto("/settings");
    if (role === "manager" || role === "owner") {
      // They see the fee values in force but have no form to change them.
      await expect(page.getByTestId("fees-in-force")).toBeVisible();
      await expect(page.getByTestId("fee-form")).toHaveCount(0);
    } else {
      await expect(page.getByTestId("access-denied")).toBeVisible();
    }
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:saveFeeParameter");
    await postAction(page.request, "/settings", fields, baseURL!);
    expect(await deniedCount(uid, "action:saveFeeParameter")).toBe(before + 1);
    await page.context().close();
  }
  expect((await rows(orgA)).map((r) => Number(r.value))).toEqual([3.5]);

  // Organization B's administrator writes only into organization B.
  const other = await as(browser, baseURL!, "admin", "b");
  await postAction(other.request, "/settings", fields, baseURL!);
  await other.context().close();
  expect((await rows(orgA)).map((r) => Number(r.value))).toEqual([3.5]);
});
