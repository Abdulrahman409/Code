import type { Browser } from "@playwright/test";
import ExcelJS from "exceljs";
import {
  deniedCount,
  email,
  expect,
  formFields,
  freshIp,
  one,
  pool,
  postAction,
  signIn,
  test,
  userId,
  type RoleKey,
} from "../support/e2e";

/**
 * After-pilot item 7 step 2: improvement scenarios on the property page.
 *
 * A made-up building held 5 of 8 by a new lead owner and 3 of 8 by the
 * seeded owner account, worth 1,000,000. Unit 1 is let at 60,000 a year,
 * unit 2 is vacant, and 12,000 was spent in the last 12 months. Partly let,
 * so no vacant fee. Worked by hand over 5 years at 8%:
 *   keep: 48,000 a year, 240,000 in all; present value 191,650.08
 *   lease unit 2 at 40,000 from month 4: 78,000 in year 1 then 88,000,
 *     430,000 in all (+190,000); present value 342,099.22 (+150,449.14)
 *   sell at 1,200,000 less 30,000 costs: 1,170,000 now
 *   the co-owner's 3 of 8: keep 90,000.00, lease 161,250.00, +71,250.00
 * All test data is invented.
 */

test.describe.configure({ mode: "serial" });

const CODE = "A-E2E-SCN-1";
const ID = "e2e-scn-asset";
const LEAD = "e2e-scn-lead";
const PAGE = `/assets/${ID}/scenarios`;
// A server action is posted to a page that uses it.
const NEW = `${PAGE}/new?kind=LEASE`;

let org = "";
let coOwner = "";

async function as(browser: Browser, baseURL: string, role: RoleKey, o: "a" | "b" = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  page.on("dialog", (d) => d.accept());
  await signIn(page, email(role, o));
  return page;
}

async function cleanUp() {
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "ScenarioChoice" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Scenario" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Expense" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Lease" WHERE id = 'e2e-scn-lease'`);
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "AssetShare" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ID]);
  await pool.query(`DELETE FROM "Owner" WHERE id = $1`, [LEAD]);
}

const scenarios = () =>
  pool
    .query<{ kind: string; name: string }>(
      `SELECT kind::text, name FROM "Scenario" WHERE "assetId" = $1 ORDER BY "createdAt"`,
      [ID],
    )
    .then((r) => r.rows);

const cell = (col: string, measure: string) =>
  `[data-testid="scenario-cell"][data-col="${col}"][data-measure="${measure}"]`;

/** Saves the form and waits until the scenarios page is back. */
async function saveAndBack(page: import("@playwright/test").Page) {
  await page.getByTestId("scenario-save").click();
  await page.waitForURL((u) => u.pathname === PAGE);
  await expect(page.getByTestId("page-scenarios")).toBeVisible();
}

async function colId(name: string) {
  return (
    await one<{ id: string }>(`SELECT id FROM "Scenario" WHERE "assetId" = $1 AND name = $2`, [
      ID,
      name,
    ])
  ).id;
}

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; owner: string }>(
    `SELECT "organizationId" AS org, "ownerId" AS owner FROM "user" WHERE email = $1`,
    [email("owner")],
  );
  org = ref.org;
  coOwner = ref.owner;
  const manager = await userId(email("manager"));
  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, 'مالك رئيسي للسيناريوهات', now())`,
    [LEAD, org],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, name, type, "shareTotal", "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'عمارة السيناريوهات', 'BUILDING', 8, 'APPROVED', now())`,
    [ID, org, LEAD, CODE],
  );
  await pool.query(
    `INSERT INTO "AssetShare" ("organizationId", "assetId", "ownerId", parts, "updatedAt")
     VALUES ($1, $2, $3, 5, now()), ($1, $2, $4, 3, now())`,
    [org, ID, LEAD, coOwner],
  );
  await pool.query(
    `INSERT INTO "BuildingDetails" ("assetId", "organizationId", "marketValue") VALUES ($1, $2, 1000000)`,
    [ID, org],
  );
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ('e2e-scn-u1', $1, $2, '1', 'APARTMENT', 'OCCUPIED', now()),
            ('e2e-scn-u2', $1, $2, '2', 'APARTMENT', 'VACANT', now())`,
    [org, ID],
  );
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate", "annualRent", "paymentFrequency", "updatedAt")
     VALUES ('e2e-scn-lease', $1, 'e2e-scn-u1', 'مستأجر تجريبي', current_date - 100, current_date + 265, 60000, 'ANNUAL', now())`,
    [org],
  );
  await pool.query(
    `INSERT INTO "Expense" (id, "organizationId", "assetId", type, date, amount, "createdById", "updatedAt")
     VALUES ('e2e-scn-exp', $1, $2, 'MAINTENANCE', current_date - 30, 12000, $3, now())`,
    [org, ID, manager],
  );
});
test.afterAll(cleanUp);

test("the manager adds, edits and deletes options and sees them side by side", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto(`/assets/${ID}`);
  await page.getByTestId("open-scenarios").click();
  await expect(page.getByTestId("page-scenarios")).toBeVisible();
  await expect(page.getByTestId("scenario-current-rent")).toHaveAttribute("data-value", "6000000");
  await expect(page.getByTestId("scenario-expenses12")).toHaveAttribute("data-value", "1200000");
  await expect(page.getByTestId("scenario-fee")).toHaveAttribute("data-fee", "none");
  await expect(page.locator(cell("keep", "netCash"))).toHaveAttribute("data-value", "24000000");
  await expect(page.locator(cell("keep", "npv"))).toHaveAttribute("data-value", "19165008");
  await expect(page.getByTestId("scenarios-none")).toBeVisible();

  // Lease the vacant unit at 40,000 from month 4. A month without rent is refused first.
  await page.getByTestId("scenario-add-LEASE").click();
  const form = page.getByTestId("scenario-form");
  await form.locator('input[name="name"]').fill("تأجير الوحدة الشاغرة");
  await expect(form.locator('input[name="rent_0"]')).toHaveValue("60000.00");
  await form.locator('input[name="rent_1"]').fill("40000");
  await page.getByTestId("scenario-save").click();
  await expect(form.getByRole("alert").first()).toBeVisible();
  expect(await scenarios()).toEqual([]);
  await form.locator('input[name="from_1"]').fill("4");
  await saveAndBack(page);
  const lease = await colId("تأجير الوحدة الشاغرة");
  await expect(page.locator(cell(lease, "netCash"))).toHaveAttribute("data-value", "43000000");
  await expect(page.locator(cell(lease, "netCashChange"))).toHaveAttribute(
    "data-value",
    "19000000",
  );
  await expect(page.locator(cell(lease, "npvChange"))).toHaveAttribute("data-value", "15044914");

  // Sell, starting from the market value.
  await page.getByTestId("scenario-add-SELL").click();
  await expect(form.locator('input[name="salePrice"]')).toHaveValue("1000000.00");
  await form.locator('input[name="name"]').fill("بيع العمارة");
  await form.locator('input[name="salePrice"]').fill("1200000");
  await form.locator('input[name="sellingCosts"]').fill("30000");
  await saveAndBack(page);
  const sell = await colId("بيع العمارة");
  await expect(page.locator(cell(sell, "netCash"))).toHaveAttribute("data-value", "117000000");

  // A renovation, renamed, then deleted.
  await page.getByTestId("scenario-add-RENOVATE").click();
  await form.locator('input[name="name"]').fill("ترميم");
  await form.locator('input[name="worksCost"]').fill("100000");
  await form.locator('input[name="worksMonths"]').fill("6");
  // Unit 2 let at 40,000 after the works: 100,000 plus 30,000 of rent lost
  // during the works, recovered at 3,333.33 a month from month 7: month 45.
  await form.locator('input[name="rent_1"]').fill("40000");
  await form.locator('input[name="from_1"]').fill("7");
  await saveAndBack(page);
  const renovate = await colId("ترميم");
  await page.goto(`${PAGE}/${renovate}/edit`);
  await form.locator('input[name="name"]').fill("ترميم شامل");
  await saveAndBack(page);
  await expect(page.locator(`[data-testid="scenario-col"][data-col="${renovate}"]`)).toContainText(
    "ترميم شامل",
  );
  await expect(page.locator(cell(renovate, "payback"))).toHaveAttribute("data-value", "45");
  await page
    .locator(`[data-testid="scenario-col-actions"][data-col="${renovate}"]`)
    .getByTestId("scenario-delete")
    .click();
  await expect(page.locator(`[data-testid="scenario-col"][data-col="${renovate}"]`)).toHaveCount(0);
  expect((await scenarios()).map((s) => s.kind)).toEqual(["LEASE", "SELL"]);

  // Change the starting point: expenses of 20,000 a year, then back to the records.
  await page.getByTestId("scenario-change-start").click();
  await form.locator('input[name="annualExpenses"]').fill("20000");
  await saveAndBack(page);
  await expect(page.getByTestId("scenario-start-changed")).toBeVisible();
  await expect(page.locator(cell("keep", "netCash"))).toHaveAttribute("data-value", "20000000");
  await page.getByTestId("scenario-reset-start").click();
  await expect(page.getByTestId("scenario-start-changed")).toHaveCount(0);
  await expect(page.locator(cell("keep", "netCash"))).toHaveAttribute("data-value", "24000000");
  await page.context().close();
});

test("the co-owner sees their share and marks the option they prefer", async ({
  browser,
  baseURL,
}) => {
  const lease = await colId("تأجير الوحدة الشاغرة");
  const page = await as(browser, baseURL!, "owner");
  await page.goto(PAGE);
  await expect(page.getByTestId("scenarios-by-share")).toBeVisible();
  await expect(page.locator(cell("keep", "netCash"))).toHaveAttribute("data-value", "9000000");
  await expect(page.locator(cell(lease, "netCash"))).toHaveAttribute("data-value", "16125000");
  await expect(page.locator(cell(lease, "netCashChange"))).toHaveAttribute("data-value", "7125000");
  await expect(page.getByTestId("scenario-add")).toHaveCount(0);
  await expect(page.getByTestId("scenario-edit")).toHaveCount(0);
  await expect(page.getByTestId("scenario-change-start")).toHaveCount(0);

  await page
    .locator(`[data-testid="scenario-col-actions"][data-col="${lease}"]`)
    .getByTestId("scenario-prefer")
    .click();
  await expect(
    page
      .locator(`[data-testid="scenario-col-actions"][data-col="${lease}"]`)
      .getByTestId("scenario-my-choice"),
  ).toBeVisible();
  const row = await one<{ scenarioId: string | null }>(
    `SELECT "scenarioId" FROM "ScenarioChoice" WHERE "assetId" = $1 AND "ownerId" = $2`,
    [ID, coOwner],
  );
  expect(row.scenarioId).toBe(lease);
  await page.context().close();

  // The manager sees who prefers what.
  const manager = await as(browser, baseURL!, "manager");
  await manager.goto(PAGE);
  await expect(
    manager
      .locator(`[data-testid="scenario-col-actions"][data-col="${lease}"]`)
      .getByTestId("scenario-preferred-by"),
  ).toBeVisible();
  await manager.context().close();
});

test("finance reads the scenarios but cannot change or prefer them", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "finance");
  await page.goto(PAGE);
  await expect(page.locator(cell("keep", "netCash"))).toHaveAttribute("data-value", "24000000");
  await expect(page.getByTestId("scenario-add")).toHaveCount(0);
  await expect(page.getByTestId("scenario-prefer")).toHaveCount(0);
  await expect(page.getByTestId("scenario-delete")).toHaveCount(0);
  await page.goto(`${PAGE}/new?kind=LEASE`);
  await expect(page.getByTestId("access-denied")).toBeVisible();
  await page.context().close();
});

/** The rows of the scenarios Excel file for the test building: option type and net cash. */
async function excelRows(page: import("@playwright/test").Page) {
  const res = await page.request.get("/api/export/scenarios");
  expect(res.status()).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await res.body()) as unknown as ExcelJS.Buffer);
  const rows: unknown[][] = [];
  book.worksheets[0]?.eachRow((r) => {
    if (r.getCell(1).value === CODE) rows.push([r.getCell(4).value, r.getCell(5).value]);
  });
  return rows;
}

test("the list shows each property's best option and the owners' choices, and so does Excel", async ({
  browser,
  baseURL,
}) => {
  const manager = await as(browser, baseURL!, "manager");
  await manager.goto("/scenarios");
  const row = manager.locator(`[data-testid="scenario-list-row"][data-code="${CODE}"]`);
  await expect(row.getByTestId("scenario-list-count")).toHaveText("2");
  await expect(row.getByTestId("scenario-list-keep")).toHaveAttribute("data-value", "24000000");
  // The sale gains most in present value: 1,170,000 now against 191,650.08.
  await expect(row.getByTestId("scenario-list-leading")).toHaveAttribute("data-kind", "SELL");
  await expect(row.getByTestId("scenario-list-gain")).toHaveAttribute("data-value", "97834992");
  await expect(row.getByTestId("scenario-list-prefs")).toContainText("تأجير الوحدة الشاغرة");
  expect(await excelRows(manager)).toEqual([
    ["الإبقاء على الحال", 240000],
    ["تحسين التأجير", 430000],
    ["البيع", 1170000],
  ]);
  await manager.context().close();

  // The co-owner's 3 of 8, on the page and in the file.
  const owner = await as(browser, baseURL!, "owner");
  await owner.goto("/scenarios");
  const mine = owner.locator(`[data-testid="scenario-list-row"][data-code="${CODE}"]`);
  await expect(mine.getByTestId("scenario-list-keep")).toHaveAttribute("data-value", "9000000");
  expect(await excelRows(owner)).toEqual([
    ["الإبقاء على الحال", 90000],
    ["تحسين التأجير", 161250],
    ["البيع", 438750],
  ]);
  await owner.context().close();

  const finance = await as(browser, baseURL!, "finance");
  await finance.goto("/scenarios");
  await expect(
    finance.locator(`[data-testid="scenario-list-row"][data-code="${CODE}"]`),
  ).toBeVisible();
  await finance.context().close();

  // Another company's manager does not see the building, on the page or in the file.
  const other = await as(browser, baseURL!, "manager", "b");
  await other.goto("/scenarios");
  await expect(other.getByTestId("page-scenario-list")).toBeVisible();
  await expect(other.locator(`[data-testid="scenario-list-row"][data-code="${CODE}"]`)).toHaveCount(
    0,
  );
  expect(await excelRows(other)).toEqual([]);
  await other.context().close();
});

test("agents, reviewers, the administrator and another company see nothing", async ({
  browser,
  baseURL,
}) => {
  for (const [role, o] of [
    ["agent", "a"],
    ["reviewer", "a"],
    ["admin", "a"],
    ["manager", "b"],
    ["owner", "b"],
  ] as const) {
    const page = await as(browser, baseURL!, role, o);
    const uid = await userId(email(role, o));
    const before = await deniedCount(uid, "page:scenarios");
    await page.goto(PAGE);
    await expect(page.getByTestId("access-denied")).toBeVisible();
    expect(await deniedCount(uid, "page:scenarios")).toBe(before + 1);
    await page.goto(`/assets/${ID}`);
    await expect(page.getByTestId("open-scenarios")).toHaveCount(0);
    if (o === "a") {
      await page.goto("/scenarios");
      await expect(page.getByTestId("access-denied")).toBeVisible();
      const res = await page.request.get("/api/export/scenarios");
      expect(res.status()).toBe(403);
    }
    await page.context().close();
  }
});

test("the actions refuse other roles and other companies when called directly", async ({
  browser,
  baseURL,
}) => {
  const lease = await colId("تأجير الوحدة الشاغرة");
  const manager = await as(browser, baseURL!, "manager");
  await manager.goto(NEW);
  const save = {
    ...(await formFields(manager, '[data-testid="scenario-form"]')),
    name: "محاولة من خارج الصلاحية",
  };
  await manager.goto(PAGE);
  const del = await formFields(
    manager,
    `[data-testid="scenario-col-actions"][data-col="${lease}"] [data-testid="scenario-delete-form"]`,
  );
  await manager.context().close();
  const owner = await as(browser, baseURL!, "owner");
  await owner.goto(PAGE);
  const prefer = await formFields(
    owner,
    `[data-testid="scenario-col-actions"][data-col="keep"] [data-testid="scenario-prefer-form"]`,
  );
  await owner.context().close();

  // Other roles in the same company: refused and logged.
  for (const role of ["owner", "finance", "agent", "reviewer", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:saveScenario");
    await postAction(page.request, NEW, save, baseURL!);
    expect(await deniedCount(uid, "action:saveScenario")).toBe(before + 1);
    const beforeDelete = await deniedCount(uid, "action:deleteScenario");
    await postAction(page.request, PAGE, del, baseURL!);
    expect(await deniedCount(uid, "action:deleteScenario")).toBe(beforeDelete + 1);
    await page.context().close();
  }
  for (const role of ["manager", "finance", "agent", "reviewer", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:preferScenario");
    await postAction(page.request, PAGE, prefer, baseURL!);
    expect(await deniedCount(uid, "action:preferScenario")).toBe(before + 1);
    await page.context().close();
  }

  // Another company's manager and owner: the property is not found.
  const otherManager = await as(browser, baseURL!, "manager", "b");
  await postAction(otherManager.request, NEW, save, baseURL!);
  await postAction(otherManager.request, PAGE, del, baseURL!);
  await otherManager.context().close();
  const otherOwner = await as(browser, baseURL!, "owner", "b");
  await postAction(otherOwner.request, PAGE, prefer, baseURL!);
  await otherOwner.context().close();

  expect((await scenarios()).map((s) => s.kind)).toEqual(["LEASE", "SELL"]);
  const choices = await pool.query<{ ownerId: string; scenarioId: string | null }>(
    `SELECT "ownerId", "scenarioId" FROM "ScenarioChoice" WHERE "assetId" = $1`,
    [ID],
  );
  expect(choices.rows).toEqual([{ ownerId: coOwner, scenarioId: lease }]);
});
