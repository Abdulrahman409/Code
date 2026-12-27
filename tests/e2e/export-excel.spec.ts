import type { Browser, Page } from "@playwright/test";
import ExcelJS from "exceljs";
import {
  deniedCount,
  email,
  expect,
  freshIp,
  pool,
  signIn,
  test,
  userId,
  type RoleKey,
} from "../support/e2e";

/**
 * Phase 9 step 2 (FR-18): "Export Excel" downloads the report's tables.
 * The file's totals match the figures on the screen, amounts are numbers,
 * dates are dates, sheets read right to left, and tenant names never appear.
 * Only roles that may export and may see the page can download it.
 */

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

async function workbook(page: Page, report: string) {
  const response = await page.request.get(`/api/export/${report}`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("spreadsheetml");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await response.body()) as unknown as ExcelJS.Buffer);
  return book;
}

/** A sheet's cell values, row by row (column A first). */
function rows(sheet: ExcelJS.Worksheet): ExcelJS.CellValue[][] {
  const out: ExcelJS.CellValue[][] = [];
  sheet.eachRow((row) => out.push((row.values as ExcelJS.CellValue[]).slice(1)));
  return out;
}

const lastRow = (sheet: ExcelJS.Worksheet) => rows(sheet).at(-1)!;
/** "727,500.00 ر.س" on screen, in riyals. */
const riyals = (text: string) => Number(text.replace("ر.س", "").replace(/[^\d.]/g, ""));

test("every sheet names the company under its title", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager");
  const { name } = (
    await pool.query<{ name: string }>(
      `SELECT o.name FROM "Organization" o JOIN "user" u ON u."organizationId" = o.id WHERE u.email = $1`,
      [email("manager")],
    )
  ).rows[0];
  const book = await workbook(page, "leases");
  for (const sheet of book.worksheets) expect(sheet.getCell(2, 1).value).toBe(name);
  await page.context().close();
});

test("every report downloads from its button as a right-to-left Excel file", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  for (const report of ["dashboard", "scorecards", "fees", "classification", "leases", "census"]) {
    await page.goto(`/${report}`);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("export-excel").click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      new RegExp(`^${report}-\\d{4}-\\d{2}-\\d{2}\\.xlsx$`),
    );
    const book = new ExcelJS.Workbook();
    await book.xlsx.readFile(await download.path());
    expect(book.worksheets.length).toBeGreaterThan(0);
    for (const sheet of book.worksheets) expect(sheet.views[0].rightToLeft).toBe(true);
  }
  await page.context().close();
});

test("the file's totals match the screen", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager");

  await page.goto("/dashboard");
  // The screen shows arrears and fee estimates apart; the file keeps their sum.
  const atRisk =
    riyals(await page.getByTestId("arrears-due").innerText()) +
    riyals(await page.getByTestId("fees-expected").innerText());
  const dash = await workbook(page, "dashboard");
  expect(lastRow(dash.worksheets[0])[1]).toBe(atRisk);
  const causes = await page.getByTestId("cause-amount").allInnerTexts();
  const fileCauses = rows(dash.worksheets[0]).slice(5, 5 + causes.length);
  expect(fileCauses.map((r) => r[1])).toEqual(causes.map(riyals));
  const topCodes = await page
    .getByTestId("top-action")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-code")));
  expect(
    rows(dash.worksheets[2])
      .slice(4)
      .map((r) => r[1]),
  ).toEqual(topCodes);

  await page.goto("/classification");
  const cls = await workbook(page, "classification");
  expect(lastRow(cls.worksheets[0])[7]).toBe(
    riyals(await page.getByTestId("classification-total").innerText()),
  );
  const codes = await page
    .getByTestId("classified-asset")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-code")));
  const clsRows = rows(cls.worksheets[0]);
  expect(clsRows.slice(clsRows.length - 1 - codes.length, -1).map((r) => r[1])).toEqual(codes);

  await page.goto("/fees");
  const fees = await workbook(page, "fees");
  expect(lastRow(fees.worksheets[0])[8]).toBe(
    riyals(await page.getByTestId("fees-total").innerText()),
  );
  expect(lastRow(fees.worksheets[1])[4]).toBe(
    riyals(await page.getByTestId("vacant-total").innerText()),
  );

  await page.goto("/leases");
  const leases = await workbook(page, "leases");
  // Empty cells (tenant column, case link column) are left out.
  const sum = (await page.getByTestId("arrears-sum").locator("td").allInnerTexts()).filter(
    (text) => text.trim() !== "",
  );
  // With no approved arrears the screen shows a message and the file a zero total.
  const expected = sum.length === 0 ? [0, 0, 0, 0] : sum.slice(-4).map(riyals);
  expect(lastRow(leases.worksheets[1]).slice(2)).toEqual(expected);

  await page.goto("/census");
  const census = await workbook(page, "census");
  const total = await page.getByTestId("page-census").locator("tfoot td").nth(1).innerText();
  expect(lastRow(census.worksheets[0])[1]).toBe(Number(total));

  await page.goto("/scorecards");
  const cards = await page
    .getByTestId("scorecard")
    .evaluateAll((els) =>
      els.map((e) => [
        e.getAttribute("data-agent"),
        e.querySelector('[data-testid="collection"]')?.getAttribute("data-percent") ?? "none",
      ]),
    );
  const score = await workbook(page, "scorecards");
  const scoreRows = rows(score.worksheets[0]).slice(-cards.length);
  expect(
    scoreRows.map((r) => [
      r[0],
      r[2] === null || r[2] === undefined ? "none" : String(Math.round(Number(r[2]) * 100)),
    ]),
  ).toEqual(cards);

  await page.context().close();
});

test("amounts are numbers, dates are dates, and tenant names are left out", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  const book = await workbook(page, "leases");
  const [alerts, arrears] = book.worksheets;

  // Title, the company name, two notes, a blank row and the header: data starts on row 7.
  const firstAlert = rows(alerts)[5];
  expect(firstAlert[2]).toBeInstanceOf(Date);
  expect(alerts.getRow(7).getCell(3).numFmt).toBe("yyyy-mm-dd");
  const firstArrears = rows(arrears)[5];
  expect(typeof firstArrears[5]).toBe("number");
  expect(arrears.getRow(7).getCell(6).numFmt).toBe("#,##0.00");

  const { rows: tenants } = await pool.query<{ tenantName: string }>(
    `SELECT DISTINCT l."tenantName" FROM "Lease" l JOIN "Unit" u ON u.id = l."unitId"
       JOIN "Asset" a ON a.id = u."assetId" JOIN "Organization" o ON o.id = a."organizationId"
     WHERE a.code LIKE 'A-%'`,
  );
  expect(tenants.length).toBeGreaterThan(0);
  const text = book.worksheets
    .flatMap(rows)
    .flat()
    .filter((v): v is string => typeof v === "string");
  for (const { tenantName } of tenants) {
    expect(
      text.some((s) => s.includes(tenantName)),
      "tenant name in the export",
    ).toBe(false);
  }
  await page.context().close();
});

test("another organization's manager gets only their own assets", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager", "b");
  for (const report of ["classification", "leases", "fees"]) {
    const book = await workbook(page, report);
    const text = book.worksheets
      .flatMap(rows)
      .flat()
      .filter((v) => typeof v === "string");
    expect(
      text.some((s) => /^A-/.test(s as string)),
      `${report} shows organization A`,
    ).toBe(false);
  }
  await page.context().close();
});

test("roles that may not export or may not see the page are refused, and it is logged", async ({
  browser,
  baseURL,
}) => {
  const anonymous = await browser.newContext({ baseURL });
  expect((await anonymous.request.get("/api/export/leases")).status()).toBe(401);
  await anonymous.close();

  const refused: [RoleKey, string][] = [
    ["agent", "leases"], // sees the page, may not export
    ["reviewer", "classification"],
    ["admin", "census"],
    ["finance", "dashboard"], // may export, may not see the owner page
    ["owner", "scorecards"],
  ];
  for (const [role, report] of refused) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "route:export");
    expect((await page.request.get(`/api/export/${report}`)).status(), `${role} ${report}`).toBe(
      403,
    );
    expect(await deniedCount(uid, "route:export")).toBe(before + 1);
    await page.context().close();
  }

  const manager = await as(browser, baseURL!, "manager");
  expect((await manager.request.get("/api/export/nothing")).status()).toBe(404);
  await manager.goto("/leases");
  await expect(manager.getByTestId("export-excel")).toBeVisible();
  await manager.context().close();

  const agent = await as(browser, baseURL!, "agent");
  await agent.goto("/leases");
  await expect(agent.getByTestId("page-leases")).toBeVisible();
  await expect(agent.getByTestId("export-excel")).toHaveCount(0);
  await agent.context().close();
});
