import { devices, type Browser } from "@playwright/test";
import { assetId, deniedCount, email, expect, freshIp, signIn, test, userId } from "../support/e2e";
import type { RoleKey } from "../support/e2e";

/**
 * The owner page after its design review (27 December 2026):
 * - two figures lead, arrears due and expected yearly fees, never added up;
 * - each action row names the property and, on a phone, still shows the action;
 * - the drawer says why the property is listed, for the roles that may read
 *   the classification only;
 * - every page has a "skip to content" link, and the folded phone menu is out
 *   of the keyboard's reach.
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

const riyals = (text: string) => Number((text.match(/[\d,]+\.\d{2}/)?.[0] ?? "").replace(/,/g, ""));

test("the owner page leads with arrears and fee estimates as two separate figures", async ({
  browser,
  baseURL,
}) => {
  const page = await pageFor(browser, baseURL, "owner");
  await page.goto("/dashboard");
  await expect(page.getByTestId("top-actions")).toBeVisible();
  await expect(page.getByTestId("at-risk")).toHaveCount(0);

  const cause = async (key: string) =>
    riyals(
      await page
        .locator(`[data-testid="cause"][data-cause="${key}"]`)
        .getByTestId("cause-amount")
        .innerText(),
    );
  const rent =
    (await cause("rentUpTo90")) + (await cause("rentUpTo365")) + (await cause("rentOver365"));
  const fees = (await cause("whiteLand")) + (await cause("vacant"));
  await expect
    .poll(async () => riyals(await page.getByTestId("arrears-due").innerText()))
    .toBeCloseTo(rent, 2);
  await expect
    .poll(async () => riyals(await page.getByTestId("fees-expected").innerText()))
    .toBeCloseTo(fees, 2);

  // Each row names the property, not only its code.
  const names = await page.getByTestId("top-action-name").allInnerTexts();
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) expect(name.trim().length).toBeGreaterThan(1);
  await page.context().close();
});

test("on a phone each action row shows its proposed action and nothing scrolls sideways", async ({
  browser,
  baseURL,
}) => {
  const page = await pageFor(browser, baseURL, "owner", "a", true);
  await page.goto("/dashboard");
  const rows = page.getByTestId("top-action");
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    await expect(rows.nth(i).getByTestId("row-action")).toBeVisible();
    await expect(rows.nth(i).getByTestId("row-action")).not.toBeEmpty();
  }
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  await page.context().close();
});

test("the drawer says why a property is on the action list", async ({ browser, baseURL }) => {
  const page = await pageFor(browser, baseURL, "owner");
  await page.goto("/dashboard");
  const row = page.getByTestId("top-action").first();
  const rowAmount = riyals(await row.locator("td").last().innerText());
  await row.getByRole("link").click();

  const why = page.getByTestId("drawer").getByTestId("peek-why");
  await expect(why).toBeVisible();
  await expect(why.getByTestId("peek-action")).not.toBeEmpty();
  // The amounts in the drawer add up to the row's value at risk.
  const parts = await why.getByTestId("peek-at-risk").locator("dd").allInnerTexts();
  expect(parts.map(riyals).reduce((s, n) => s + n, 0)).toBeCloseTo(rowAmount, 2);
  await page.context().close();
});

test("roles without the classification do not get the reason block", async ({
  browser,
  baseURL,
}) => {
  const id = await assetId("A-BLD-001");
  for (const role of ["agent", "reviewer"] as const) {
    const page = await pageFor(browser, baseURL, role);
    await page.goto(`/peek/asset/${id}`);
    await expect(page.getByTestId("peek")).toBeVisible();
    await expect(page.getByTestId("peek-why")).toHaveCount(0);
    await page.context().close();
  }
  const finance = await pageFor(browser, baseURL, "finance");
  await finance.goto(`/peek/asset/${id}`);
  await expect(finance.getByTestId("peek-why")).toBeVisible();
  await finance.context().close();
});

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

test("the owner page explains its figures and names its table", async ({ browser, baseURL }) => {
  const page = await pageFor(browser, baseURL, "owner");
  await page.goto("/dashboard");
  const table = page.getByTestId("top-actions");
  await expect(table).toBeVisible();
  // The title promises no fixed number of rows.
  await expect(page.locator("#top-actions-title")).not.toContainText("عشرة");
  await expect(table).toHaveAttribute("aria-labelledby", "top-actions-title");
  expect(await table.locator("thead th:not([scope=col])").count()).toBe(0);

  const how = page.getByTestId("how-calculated");
  await expect(how.locator("li").first()).toBeHidden();
  await how.locator("summary").click();
  await expect(how.locator("li")).toHaveCount(4);
  await expect(how.locator("li").first()).toBeVisible();
  await page.context().close();
});

test("on a phone the links are finger-sized and the export buttons sit at the foot", async ({
  browser,
  baseURL,
}) => {
  const page = await pageFor(browser, baseURL, "owner", "a", true);
  await page.goto("/dashboard");
  const links = [
    page.getByTestId("top-action").first().getByRole("link"),
    page.locator('a[href="/classification"].tap'),
  ];
  for (const link of links) {
    const box = (await link.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  const exportsTop = (await page.getByTestId("page-exports").boundingBox())!.y;
  const tableBottom = await page
    .getByTestId("top-actions")
    .boundingBox()
    .then((b) => b!.y + b!.height);
  expect(exportsTop).toBeGreaterThanOrEqual(tableBottom);
  await page.context().close();
});
