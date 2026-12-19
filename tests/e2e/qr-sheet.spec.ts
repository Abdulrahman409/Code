import type { Browser } from "@playwright/test";
import {
  assetId,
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
 * Design gaps D19: the unit QR sheet. Done when:
 * - the sheet prints on A5 by default and on A4 on request, with the
 *   property's name (never its code), the unit, the code, the instruction in
 *   Arabic and English, the full link in small type and the unit code;
 * - the company's maintenance phone, set by the admin, prints on every sheet
 *   and is left off when empty;
 * - one page prints every unit of a property that has a link, and says how
 *   many units it left out;
 * - the wrong role and another company cannot open the property's sheets or
 *   change the phone (refused and logged).
 *
 * All test data is invented.
 */

const TOKEN_101 = "e2e-qrs-101-".padEnd(32, "x");
const TOKEN_S1 = "e2e-qrs-s1-".padEnd(32, "x");
const PHONE = "0500000019";
let building = "";
let saved: { id: string; code: string; maintenanceToken: string | null }[] = [];
let savedPhone: string | null = null;

test.describe.configure({ mode: "serial" });

async function pageFor(browser: Browser, baseURL: string | undefined, role: RoleKey, org = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org as "a" | "b"));
  return page;
}

async function orgPhone(org: "a" | "b" = "a") {
  const row = await one<{ maintenancePhone: string | null }>(
    `SELECT o."maintenancePhone" FROM "Organization" o JOIN "user" u ON u."organizationId" = o.id
      WHERE u.email = $1`,
    [email("admin", org)],
  );
  return row.maintenancePhone;
}

test.beforeAll(async () => {
  building = await assetId("A-BLD-001");
  saved = (
    await pool.query(
      `SELECT id, code, "maintenanceToken" FROM "Unit" WHERE "assetId" = $1 ORDER BY code`,
      [building],
    )
  ).rows;
  savedPhone = await orgPhone();
  // Two of the three units get a link; 102 has none.
  await pool.query(
    `UPDATE "Unit" SET "maintenanceToken" = CASE code WHEN '101' THEN $2 WHEN 'S1' THEN $3 END
      WHERE "assetId" = $1`,
    [building, TOKEN_101, TOKEN_S1],
  );
});

test.afterAll(async () => {
  for (const u of saved) {
    await pool.query(`UPDATE "Unit" SET "maintenanceToken" = $2 WHERE id = $1`, [
      u.id,
      u.maintenanceToken,
    ]);
  }
  await pool.query(
    `UPDATE "Organization" SET "maintenancePhone" = $2 WHERE id = (
       SELECT "organizationId" FROM "user" WHERE email = $1)`,
    [email("admin"), savedPhone],
  );
});

test("the admin sets the maintenance phone and the unit sheet prints it on A5 or A4", async ({
  browser,
  baseURL,
}) => {
  const admin = await pageFor(browser, baseURL, "admin");
  await admin.goto("/settings");
  const form = admin.getByTestId("maintenance-phone-form");
  await form.locator('input[name="phone"]').fill("not a phone");
  await admin.getByTestId("maintenance-phone-save").click();
  await expect(form.getByText("أدخل رقم جوال صحيحًا.")).toBeVisible();
  await form.locator('input[name="phone"]').fill(PHONE);
  await admin.getByTestId("maintenance-phone-save").click();
  await expect(admin.getByTestId("maintenance-phone-saved")).toBeVisible();
  expect(await orgPhone()).toBe(PHONE);

  const unit101 = saved.find((u) => u.code === "101")!;
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto(`/assets/${building}/units/${unit101.id}`);
  await manager.getByTestId("tenant-qr-sheet").click();
  const sheet = manager.getByTestId("qr-sheet");
  await expect(sheet).toHaveCount(1);
  await expect(sheet).toHaveAttribute("data-size", "a5");
  await expect(manager.getByTestId("sheet-title")).toContainText("عمارة العليا A");
  await expect(manager.getByTestId("sheet-title")).toContainText("101");
  await expect(sheet).not.toContainText("A-BLD-001");
  await expect(manager.getByTestId("sheet-type")).toHaveText("مبنى");
  await expect(manager.getByTestId("sheet-instruction")).toHaveText(
    "امسح الرمز للإبلاغ عن الصيانة أو الاستفسار عن الوحدة",
  );
  await expect(sheet).toContainText("Scan to report maintenance or view unit info");
  await expect(manager.getByTestId("sheet-url")).toContainText(`/m/${TOKEN_101}`);
  await expect(manager.getByTestId("sheet-serial")).toHaveText("101");
  await expect(manager.getByTestId("sheet-phone")).toContainText(PHONE);
  await expect(manager.getByTestId("sheet-qr").locator("svg")).toBeVisible();
  await expect(manager.getByTestId("qr-print")).toBeVisible();
  // The A5 sheet is 148 mm wide on screen (about 559 px at 96 dpi).
  const a5 = await sheet.boundingBox();
  expect(Math.round(a5!.width)).toBeGreaterThanOrEqual(557);
  expect(Math.round(a5!.width)).toBeLessThanOrEqual(561);

  await manager.getByTestId("size-a4").click();
  await expect(manager.getByTestId("qr-sheet")).toHaveAttribute("data-size", "a4");
  const a4 = await manager.getByTestId("qr-sheet").boundingBox();
  expect(Math.round(a4!.width)).toBeGreaterThanOrEqual(791);
  expect(Math.round(a4!.width)).toBeLessThanOrEqual(796);
  // The printed page uses the matching paper size and no browser margins.
  const pageRule = await manager.evaluate(() =>
    [...document.querySelectorAll("style")]
      .map((s) => s.textContent)
      .find((t) => t?.includes("@page")),
  );
  expect(pageRule).toContain("A4 portrait");

  // An empty phone leaves the line off the sheet.
  await form.locator('input[name="phone"]').fill("");
  await admin.getByTestId("maintenance-phone-save").click();
  // The "saved" note is still showing from the first save, so wait on the row.
  await expect.poll(orgPhone).toBeNull();
  await manager.reload();
  await expect(manager.getByTestId("qr-sheet")).toHaveCount(1);
  await expect(manager.getByTestId("sheet-phone")).toHaveCount(0);

  await admin.context().close();
  await manager.context().close();
});

test("one page prints every linked unit of a property and counts the rest", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto(`/assets/${building}`);
  await manager.getByTestId("print-all-qr").click();
  await expect(manager.getByTestId("page-asset-qr")).toBeVisible();
  const sheets = manager.getByTestId("qr-sheet");
  await expect(sheets).toHaveCount(2);
  await expect(sheets.nth(0)).toHaveAttribute("data-unit", "101");
  await expect(sheets.nth(1)).toHaveAttribute("data-unit", "S1");
  await expect(sheets.nth(1).getByTestId("sheet-url")).toContainText(`/m/${TOKEN_S1}`);
  // 102 and any unit other tests added to the building have no link.
  await expect(manager.getByTestId("sheets-skipped")).toHaveAttribute(
    "data-count",
    String(saved.length - 2),
  );
  await manager.getByTestId("size-a4").click();
  await expect(manager.getByTestId("qr-sheet").first()).toHaveAttribute("data-size", "a4");
  await expect(manager.getByTestId("qr-sheet")).toHaveCount(2);

  // The agent assigned to the building may print them too.
  const agent = await pageFor(browser, baseURL, "agent");
  await agent.goto(`/assets/${building}/qr`);
  await expect(agent.getByTestId("qr-sheet")).toHaveCount(2);

  // With no linked unit there is nothing to print, and the link is hidden.
  const warehouse = await assetId("A-WHS-001");
  await manager.goto(`/assets/${warehouse}`);
  await expect(manager.getByTestId("units-section")).toBeVisible();
  await expect(manager.getByTestId("print-all-qr")).toHaveCount(0);
  await manager.goto(`/assets/${warehouse}/qr`);
  await expect(manager.getByTestId("sheets-none")).toBeVisible();

  await manager.context().close();
  await agent.context().close();
});

test("the wrong role and another company cannot open the sheets or change the phone", async ({
  browser,
  baseURL,
}) => {
  // Property sheets: finance has no maintenance work, company B cannot see A's property.
  for (const [role, org] of [
    ["finance", "a"],
    ["manager", "b"],
  ] as const) {
    const page = await pageFor(browser, baseURL, role, org);
    const uid = await userId(email(role, org));
    const before = await deniedCount(uid, "page:assetQr");
    await page.goto(`/assets/${building}/qr`);
    await expect(page.getByTestId("access-denied")).toBeVisible();
    await expect(page.getByTestId("qr-sheet")).toHaveCount(0);
    expect(await deniedCount(uid, "page:assetQr"), `${role} ${org}`).toBe(before + 1);
    await page.context().close();
  }

  // The phone: only the admin, and only for the admin's own company.
  const admin = await pageFor(browser, baseURL, "admin");
  await admin.goto("/settings");
  const fields = await formFields(admin, '[data-testid="maintenance-phone-form"]');
  await admin.context().close();
  const before = await orgPhone();
  for (const role of ["manager", "agent", "finance", "owner", "reviewer"] as const) {
    const page = await pageFor(browser, baseURL, role);
    const uid = await userId(email(role));
    const denied = await deniedCount(uid, "action:updateMaintenancePhone");
    await postAction(page.request, "/settings", { ...fields, phone: "0511111111" }, baseURL!);
    expect(await deniedCount(uid, "action:updateMaintenancePhone"), role).toBe(denied + 1);
    await page.context().close();
  }
  expect(await orgPhone()).toBe(before);

  // Company B's admin changes company B's phone, never company A's.
  const adminB = await pageFor(browser, baseURL, "admin", "b");
  const bBefore = await orgPhone("b");
  await postAction(adminB.request, "/settings", { ...fields, phone: "0522222222" }, baseURL!);
  expect(await orgPhone("b")).toBe("0522222222");
  expect(await orgPhone()).toBe(before);
  await pool.query(
    `UPDATE "Organization" SET "maintenancePhone" = $2 WHERE id = (
       SELECT "organizationId" FROM "user" WHERE email = $1)`,
    [email("admin", "b"), bBefore],
  );
  await adminB.context().close();
});
