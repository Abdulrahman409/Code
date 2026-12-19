import type { Browser } from "@playwright/test";
import { email, expect, freshIp, one, signIn, test, type RoleKey } from "../support/e2e";

/**
 * Phase 9 step 1 (FR-18): "Export PDF" prints the report page through the
 * browser. In print the menu and buttons are gone and tenant names never
 * appear. Roles without export rights get no button.
 *
 * Design gap D20: every printed report opens with the company letterhead
 * (name, report title, period, reference) and four summary figures, and
 * every page ends with who issued it, when, and "page X of Y".
 */

const REPORTS = [
  "/dashboard",
  "/fees",
  "/classification",
  "/leases",
  "/scorecards",
  "/census",
  "/net-income",
];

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
  const manager = await one<{ name: string }>(`SELECT name FROM "user" WHERE email = $1`, [
    email("manager"),
  ]);
  const org = await one<{ name: string }>(
    `SELECT o.name FROM "Organization" o JOIN "user" u ON u."organizationId" = o.id
      WHERE u.email = $1`,
    [email("manager")],
  );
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
    const head = page.getByTestId("print-letterhead");
    await expect(head, path).toBeVisible();
    await expect(page.getByTestId("letterhead-company")).toHaveText(org.name);
    await expect(page.getByTestId("letterhead-title")).not.toBeEmpty();
    await expect(page.getByTestId("letterhead-period")).toContainText(/\d{4}-\d{2}-\d{2}/);
    await expect(page.getByTestId("letterhead-ref")).toHaveText(
      /^RPT-(DASH|FEES|CLASS|LEASES|SCORE|CENSUS|NET)-\d{8}-\d{4}$/,
    );
    await expect(page.getByTestId("print-kpi")).toHaveCount(4);
    // The report letterhead replaces the plain company line.
    await expect(page.getByTestId("print-brand")).toBeHidden();
    // The running footer: issued by whom and when, page X of Y, 16 mm margins.
    const rules = await page.evaluate(() =>
      [...document.querySelectorAll("style")]
        .map((s) => s.textContent ?? "")
        .find((t) => t.includes("counter(pages)")),
    );
    expect(rules, path).toContain(`أُصدر بواسطة: \u2068${manager.name}\u2069 · `);
    expect(rules).toContain('"صفحة " counter(page) " من " counter(pages)');
    expect(rules).toContain("margin: 16mm");
    await expect(page.getByTestId("export-buttons")).toBeHidden();
    const pdf = await page.pdf({ format: "A4" });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(10_000);
    await page.emulateMedia({ media: "screen" });
    // On screen the letterhead stays out of the way.
    await expect(page.getByTestId("print-letterhead")).toBeHidden();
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
