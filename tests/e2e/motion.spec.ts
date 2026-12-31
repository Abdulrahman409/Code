import type { Browser } from "@playwright/test";
import { email, expect, freshIp, signIn, test } from "../support/e2e";

/**
 * Motion and NumberFlow (31 December 2026). Movement is kept to three places:
 * a headline figure whose value changed since it was last seen, the results
 * of a page whose filter changed, and the record drawer opening. Each lasts
 * 200 ms or less, none runs when the device asks for less motion, and the
 * page still calls no server but ours.
 */

async function open(browser: Browser, baseURL: string | undefined, reducedMotion = false) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    baseURL,
    locale: "ar-SA",
    reducedMotion: reducedMotion ? "reduce" : "no-preference",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email("owner"));
  return page;
}

/** Makes the page believe it last showed this figure with another value. */
const remember = (key: string, value: string) =>
  `window.sessionStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)})`;

test("a headline figure stands still on a first visit and rolls only when its value changed", async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL);
  await page.goto("/dashboard");
  const figure = page.getByTestId("market-value");
  await expect(figure).toBeVisible();
  const exact = await figure.innerText();
  // First visit: nothing rolls, and the exact figure is what is shown.
  await page.waitForTimeout(300);
  await expect(page.locator("[data-rolled]")).toHaveCount(0);

  // Same value again: still nothing.
  await page.reload();
  await page.waitForTimeout(300);
  await expect(page.locator("[data-rolled]")).toHaveCount(0);

  // A different value was seen before: the digits roll, then the exact figure stands.
  await page.evaluate(remember("flow:/dashboard:market-value", "100"));
  await page.reload();
  // The roll lasts 200 ms, too short to catch reliably; its mark stays.
  await expect(page.locator("[data-rolled]:has([data-testid=market-value])")).toHaveCount(1);
  await expect(page.getByTestId("market-value-rolling")).toHaveCount(0, { timeout: 1500 });
  await expect(figure).toHaveText(exact);
  await expect(figure).toHaveCSS("opacity", "1");
  await page.context().close();
});

test("with reduced motion nothing rolls, reveals or slides", async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL, true);
  await page.goto("/dashboard");
  await expect(page.getByTestId("market-value")).toBeVisible();
  await page.evaluate(remember("flow:/dashboard:market-value", "100"));
  await page.reload();
  await page.waitForTimeout(300);
  await expect(page.locator("[data-rolled]")).toHaveCount(0);

  await page.goto("/classification");
  await page.goto("/classification?city=riyadh");
  await expect(page.getByTestId("filter-results")).toBeVisible();
  await page.waitForTimeout(200);
  await expect(page.getByTestId("filter-results")).not.toHaveAttribute("data-revealed");

  // The drawer is in place at once.
  // The register always lists this owner's properties, whatever other tests changed.
  await page.goto("/assets");
  await page.getByTestId("tree-asset").first().getByRole("link").first().click();
  const panel = page.getByTestId("drawer").getByRole("dialog");
  await expect(panel).toBeVisible();
  expect((await panel.boundingBox())!.x).toBe(0);
  await page.context().close();
});

test("results settle once after the filter changes, and not on the same filter", async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL);
  await page.goto("/classification");
  const results = page.getByTestId("filter-results");
  await expect(results).toBeVisible();
  await page.waitForTimeout(200);
  await expect(results).not.toHaveAttribute("data-revealed");

  await page.goto("/classification?city=riyadh");
  await expect(results).toHaveAttribute("data-revealed", "riyadh");
  await expect(results).toHaveCSS("opacity", "1");

  await page.reload();
  await expect(results).toBeVisible();
  await page.waitForTimeout(200);
  await expect(results).not.toHaveAttribute("data-revealed");
  await page.context().close();
});

test("the drawer still opens from the inline-end edge, no page calls another server, and nothing errors", async ({
  browser,
  baseURL,
}) => {
  const page = await open(browser, baseURL);
  const outside: string[] = [];
  const own = new URL(baseURL!).host;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.name));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text().slice(0, 80));
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.host !== own) outside.push(request.url());
  });
  // The register always lists this owner's properties, whatever other tests changed.
  await page.goto("/assets");
  await page.getByTestId("tree-asset").first().getByRole("link").first().click();
  const panel = page.getByTestId("drawer").getByRole("dialog");
  await expect(panel).toBeVisible();
  // Arabic: the inline-end edge is the left; the panel comes to rest there.
  await expect.poll(async () => (await panel.boundingBox())!.x).toBe(0);
  await page.keyboard.press("Escape");
  await page.goto("/overview");
  await page.goto("/classification?city=riyadh");
  await page.waitForLoadState("networkidle");
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
  await page.context().close();
});
