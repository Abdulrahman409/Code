import type { Browser } from "@playwright/test";
import {
  assetId,
  deniedCount,
  email,
  expect,
  freshIp,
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
  await expect(drawer.getByTestId("peek-title")).toHaveText("A-BLD-001");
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
  await expect(page.getByTestId("page-peek").getByTestId("peek-title")).toHaveText("A-BLD-001");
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
