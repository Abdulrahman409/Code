import type { Browser } from "@playwright/test";
import { email, expect, freshIp, one, signIn, test, type RoleKey } from "../support/e2e";

/**
 * Phase 9 step 1 (FR-18): "Export PDF" prints the report page through the
 * browser. In print the menu and buttons are gone, the export date shows,
 * and tenant names never appear. Roles without export rights get no button.
 */

const REPORTS = ["/dashboard", "/fees", "/classification", "/leases", "/scorecards", "/census"];

async function as(browser: Browser, baseURL: string, role: RoleKey) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role));
  return page;
}

test("every report page prints cleanly to PDF for the portfolio manager", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  for (const path of REPORTS) {
    await page.goto(path);
    // The button opens the browser's print dialog.
    await page.evaluate(() => {
      (window as unknown as { printed: number }).printed = 0;
      window.print = () => {
        (window as unknown as { printed: number }).printed += 1;
      };
    });
    await page.getByTestId("export-pdf").click();
    expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);

    await page.emulateMedia({ media: "print" });
    await expect(page.locator("aside")).toBeHidden();
    await expect(page.getByTestId("export-buttons")).toBeHidden();
    await expect(page.getByTestId("printed-on")).toBeVisible();
    const pdf = await page.pdf({ format: "A4" });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(10_000);
    await page.emulateMedia({ media: "screen" });
  }
  await page.context().close();
});

test("tenant names are on screen but never in the printed leases page", async ({
  browser,
  baseURL,
}) => {
  const { tenantName } = await one<{ tenantName: string }>(
    `SELECT l."tenantName" FROM "Lease" l JOIN "Unit" u ON u.id = l."unitId"
       JOIN "Asset" a ON a.id = u."assetId" WHERE a.code = 'A-BLD-001' LIMIT 1`,
  );
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/leases");
  await expect(page.getByText(tenantName).first()).toBeVisible();
  await page.emulateMedia({ media: "print" });
  for (const el of await page.getByText(tenantName).all()) await expect(el).toBeHidden();
  await page.context().close();
});

test("roles without export rights see no export button", async ({ browser, baseURL }) => {
  const agent = await as(browser, baseURL!, "agent");
  await agent.goto("/leases");
  await expect(agent.getByTestId("page-leases")).toBeVisible();
  await expect(agent.getByTestId("export-pdf")).toHaveCount(0);
  await agent.context().close();

  for (const role of ["owner", "finance"] as const) {
    const page = await as(browser, baseURL!, role);
    await page.goto("/fees");
    await expect(page.getByTestId("export-pdf")).toBeVisible();
    await page.context().close();
  }
});
