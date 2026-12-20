import { email, expect, signIn, test } from "../support/e2e";

/**
 * Pilot preparation: the setup readiness page. The seed companies hold demo
 * accounts (@example.test), so they are never ready for real data; everything
 * else the seed sets shows as set. The rules are unit-tested in
 * tests/unit/setup-readiness.test.ts; a company from the clean start is
 * checked on a real stack (docs/PILOT.md).
 */

test("the admin sees the demo accounts block real data, and every other required item set", async ({
  page,
}) => {
  await signIn(page, email("admin"));
  await page.goto("/settings");
  await page.getByTestId("settings-setup-link").click();
  await expect(page.getByTestId("page-setup")).toBeVisible();
  await expect(page.getByTestId("setup-verdict")).toHaveAttribute("data-ready", "no");

  const item = (key: string) => page.locator(`[data-testid="setup-item"][data-key="${key}"]`);
  await expect(item("demoAccounts")).toHaveAttribute("data-done", "no");
  // Company A's six demo accounts, not B's.
  await expect(item("demoAccounts")).toContainText("6");
  for (const key of ["manager", "reviewer", "fees", "rules"]) {
    await expect(item(key), key).toHaveAttribute("data-done", "yes");
  }
  await expect(page.getByTestId("setup-required").getByTestId("setup-item")).toHaveCount(5);

  // Each line opens the place where it is set.
  await item("caseDays").getByTestId("setup-go").click();
  await expect(page).toHaveURL(/\/settings#case-days$/);
  await expect(page.getByTestId("page-settings")).toBeVisible();

  // The menu lights the setup entry alone on its page.
  await page.goto("/settings/setup");
  await expect(page.locator('[data-testid="nav-setup"][aria-current="page"]')).toBeVisible();
  await expect(page.locator('[data-testid="nav-settings"][aria-current="page"]')).toHaveCount(0);
});
