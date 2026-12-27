import { devices, type Browser } from "@playwright/test";
import { assetId, deniedCount, email, expect, freshIp, signIn, test, userId } from "../support/e2e";
import type { RoleKey } from "../support/e2e";

/**
 * App-wide fixes from the owner page's design review (27 December 2026):
 * every page has a "skip to content" link, the folded phone menu is out of
 * the keyboard's reach, and the drawer's reason block never reaches another
 * organization. The owner page's own checks are in owner-dashboard.spec.ts,
 * beside the data they need.
 */

const PHONE = devices["iPhone 13"];

async function pageFor(
  browser: Browser,
  baseURL: string | undefined,
  role: RoleKey,
  org: "a" | "b" = "a",
  phone = false,
) {
  const context = await browser.newContext({
    ...(phone ? PHONE : { viewport: { width: 1366, height: 768 } }),
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org));
  return page;
}

test("another organization's property shows no summary and no reason block", async ({
  browser,
  baseURL,
}) => {
  const id = await assetId("A-BLD-001");
  const page = await pageFor(browser, baseURL, "owner", "b");
  const uid = await userId(email("owner", "b"));
  const before = await deniedCount(uid, "page:peek-asset");
  await page.goto(`/peek/asset/${id}`);
  await expect(page.getByTestId("access-denied")).toBeVisible();
  await expect(page.getByTestId("peek-why")).toHaveCount(0);
  expect(await deniedCount(uid, "page:peek-asset")).toBe(before + 1);
  await page.context().close();
});

test("the first Tab stop skips to the page content", async ({ browser, baseURL }) => {
  const page = await pageFor(browser, baseURL, "manager");
  await page.goto("/assets");
  await page.keyboard.press("Tab");
  const skip = page.getByTestId("skip-link");
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("main#main")).toBeFocused();
  await page.context().close();
});

test("on a phone the folded menu is out of the keyboard's reach until it is opened", async ({
  browser,
  baseURL,
}) => {
  const page = await pageFor(browser, baseURL, "manager", "a", true);
  await page.goto("/assets");
  const menu = page.locator("aside");
  await expect(menu).toHaveAttribute("inert", "");
  // Tab from the menu button lands in the page, not in the folded menu.
  await page.getByTestId("menu-open").focus();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("aside"))).toBe(false);

  await page.getByTestId("menu-open").click();
  await expect(menu).not.toHaveAttribute("inert");
  await expect(page.getByTestId("main-nav")).toBeInViewport();
  await page.context().close();
});

test("the district plan sits behind the menu and the page, takes no space and does not print", async ({
  browser,
  baseURL,
}) => {
  const page = await pageFor(browser, baseURL, "owner");
  await page.goto("/classification");
  const image = (selector: string) =>
    page.locator(selector).evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(await image(".plan-sheet")).toContain("district-plan-on-light.svg");
  expect(await image("aside.plan-dark")).toContain("district-plan-on-dark.svg");
  // The drawing comes from this server and is a real picture.
  const plan = await page.request.get("/brand/district-plan-on-light.svg");
  expect(plan.status()).toBe(200);
  expect(plan.headers()["content-type"]).toContain("image/svg+xml");
  // Summary figures carry the survey corner mark.
  const mark = await page
    .locator(".stat-card")
    .first()
    .evaluate((el) => getComputedStyle(el, "::after").borderTopWidth);
  expect(parseFloat(mark)).toBeGreaterThan(0);
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);

  await page.emulateMedia({ media: "print" });
  expect(await image(".plan-sheet")).toBe("none");
  await page.context().close();
});
