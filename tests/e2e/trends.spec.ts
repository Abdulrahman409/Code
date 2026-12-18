import type { Browser } from "@playwright/test";
import { email, expect, freshIp, signIn, test, type RoleKey } from "../support/e2e";

/**
 * Monthly trends (after-pilot item 10 step 2). The months are frozen on the
 * first signed-in request after the seed, so the tests check how the pages
 * agree with each other rather than fixed amounts other specs may move.
 */

async function as(browser: Browser, baseURL: string, role: RoleKey) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role));
  return { context, page };
}

/** "2026-11" for the month before the current one in Riyadh. */
function lastMonth(): string {
  const now = new Date(Date.now() + 3 * 3600e3);
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}

test("manager: twelve frozen months, six charts, latest month first in the table", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await as(browser, baseURL!, "manager");
  await page.goto("/trends");
  await expect(page.getByTestId("page-trends")).toBeVisible();
  const rows = page.getByTestId("trend-row");
  await expect(rows).toHaveCount(12);
  await expect(rows.first()).toHaveAttribute("data-month", lastMonth());
  for (const id of ["collection", "occupancy", "arrears", "risk", "money", "yield"]) {
    await expect(page.getByTestId(`chart-${id}`).locator("li")).toHaveCount(12);
  }
  for (const id of ["kpi-collection", "kpi-occupancy", "kpi-risk", "kpi-yield"]) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  // First run: every month was rebuilt from the records, and says so.
  await expect(page.getByTestId("trends-notes")).toBeVisible();
  await context.close();
});

test("manager: a month's property rows add up to its line on the trends page", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await as(browser, baseURL!, "manager");
  await page.goto("/trends");
  const line = page.locator(`[data-testid="trend-row"]`).nth(1);
  const month = (await line.getAttribute("data-month"))!;
  const collected = Number(await line.getAttribute("data-collected"));
  await line.getByRole("link").click();
  await expect(page.getByTestId("page-trends-month")).toBeVisible();
  expect(page.url()).toContain(`/trends/${month}`);
  const values = await page
    .getByTestId("month-row")
    .evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-collected"))));
  expect(values.reduce((a, b) => a + b, 0)).toBe(collected);

  // On to one property: its frozen figure matches its row.
  const first = page.getByTestId("month-row").first();
  const rowCollected = await first.getAttribute("data-collected");
  await first.getByRole("link").click();
  await expect(page.getByTestId("page-trends-property")).toBeVisible();
  await expect(page.getByTestId("property-payments")).toBeVisible();
  const shown = (await page.getByTestId("frozen-rentCollected").innerText()).replace(/[,.]/g, "");
  expect(Number(shown)).toBe(Number(rowCollected));
  await context.close();
});

test("manager: the type filter carries to the month page and keeps only that type", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await as(browser, baseURL!, "manager");
  await page.goto("/trends");
  await page.getByTestId("filter-type").selectOption("LAND");
  await page.getByTestId("filter-apply").click();
  await expect(page).toHaveURL(/type=LAND/);
  await page.getByTestId("trend-row").first().getByRole("link").click();
  await expect(page).toHaveURL(/\/trends\/\d{4}-\d{2}\?type=LAND/);
  const codes = await page
    .getByTestId("month-row")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-code")));
  expect(codes.length).toBeGreaterThan(0);
  expect(codes.every((c) => c?.startsWith("A-LND"))).toBe(true);
  await context.close();
});

test("overview: past months on the chart are the frozen figures", async ({ browser, baseURL }) => {
  const { context, page } = await as(browser, baseURL!, "manager");
  await page.goto("/trends");
  const line = page.locator(`[data-testid="trend-row"]`).first();
  const month = (await line.getAttribute("data-month"))!;
  const due = await line.getAttribute("data-due");
  const collected = await line.getAttribute("data-collected");
  await page.goto("/overview");
  const bar = page.getByTestId("collection-chart").locator(`li[data-month="${month}"]`);
  await expect(bar).toHaveAttribute("data-due", due!);
  await expect(bar).toHaveAttribute("data-collected", collected!);
  await page.getByTestId("trend-link").click();
  await expect(page.getByTestId("page-trends")).toBeVisible();
  await context.close();
});

test("owner: no owner filter, and only the owner's own properties", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await as(browser, baseURL!, "owner");
  await page.goto("/trends");
  await expect(page.getByTestId("trend-row")).toHaveCount(12);
  await expect(page.getByTestId("filter-owner")).toHaveCount(0);
  await page.getByTestId("trend-row").first().getByRole("link").click();
  const codes = await page
    .getByTestId("month-row")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-code")));
  for (const c of codes) expect(["A-BLD-001", "A-LND-001", "A-WHS-001"]).toContain(c);
  await context.close();
});
