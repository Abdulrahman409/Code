import { devices } from "@playwright/test";
import { email, expect, signIn, test, type RoleKey } from "../support/e2e";

/**
 * The reports page lists each report the signed-in role may open, with its
 * Excel file; and the owner page fits a phone without scrolling sideways.
 */

const ALL = [
  "dashboard",
  "net-income",
  "leases",
  "fees",
  "classification",
  "compare",
  "scenarios",
  "short-term",
  "scorecards",
  "census",
];
/** What each role's own pages allow (src/lib/authz/permissions.ts). */
const EXPECTED: Partial<Record<RoleKey, string[]>> = {
  manager: ALL,
  owner: ALL.filter((r) => r !== "scorecards"),
  finance: ALL.filter((r) => !["dashboard", "scorecards", "census"].includes(r)),
};

for (const [role, reports] of Object.entries(EXPECTED) as [RoleKey, string[]][]) {
  test(`reports page lists what the ${role} may open, and each one opens and downloads`, async ({
    page,
  }) => {
    await signIn(page, email(role, "a"));
    await page.goto("/reports");
    const rows = page.getByTestId("report-row");
    await expect(rows).toHaveCount(reports.length);
    expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-report")))).toEqual(
      reports,
    );
    for (const report of reports) {
      const row = page.locator(`[data-testid="report-row"][data-report="${report}"]`);
      const href = await row.getByTestId("report-open").getAttribute("href");
      const excel = await row.getByTestId("report-excel").getAttribute("href");
      const file = await page.request.get(excel!);
      expect(file.status(), `${report} Excel`).toBe(200);
      expect(file.headers()["content-type"]).toContain("spreadsheet");
      const opened = await page.request.get(href!);
      expect(opened.status(), `${report} page`).toBe(200);
      expect(await opened.text()).not.toContain('data-testid="access-denied"');
    }
  });
}

for (const role of ["agent", "reviewer", "admin"] as RoleKey[]) {
  test(`reports page is refused to the ${role}`, async ({ page }) => {
    await signIn(page, email(role, "a"));
    await page.goto("/reports");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    await expect(page.getByTestId("report-row")).toHaveCount(0);
  });
}

test("owner page and reports page fit a phone without sideways scrolling", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ ...devices["iPhone 13"], baseURL });
  const page = await context.newPage();
  await signIn(page, email("owner", "a"));
  for (const path of ["/dashboard", "/reports"]) {
    await page.goto(path);
    await expect(page.locator("main h1").first()).toBeVisible();
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways, path).toBeLessThanOrEqual(0);
  }
  await context.close();
});
