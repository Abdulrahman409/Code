import type { Browser, Page } from "@playwright/test";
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
 * After-pilot item 11 step 2: booking statements.
 *
 * A made-up building with two apartments and a rest house, all let by the
 * night from 1 January 2027. A platform-style file (English headers, a guest
 * name column, a status word the app does not know) is matched, previewed and
 * confirmed; then our own template replaces one booking, leaves one as it is
 * and adds one. Guest names are invented and must never be saved.
 */

test.describe.configure({ mode: "serial" });

const BUILDING = "e2e-stm-bld";
const REST = "e2e-stm-rest";
const UNITS = ["e2e-stm-u1", "e2e-stm-u2", "e2e-stm-r"];
const LIST = "/short-term/statements";
const GUEST = "ضيف تجريبي أول";

let org = "";

async function as(browser: Browser, baseURL: string, role: RoleKey, o: "a" | "b" = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, o));
  return page;
}

async function cleanUp() {
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = ANY($1)`, [[BUILDING, REST]]);
  await pool.query(`DELETE FROM "Booking" WHERE "assetId" = ANY($1)`, [[BUILDING, REST]]);
  await pool.query(`DELETE FROM "StatementBatch" WHERE "fileName" LIKE 'e2e-stm-%'`);
  await pool.query(`DELETE FROM "StatementMapping" WHERE "organizationId" = $1`, [org]);
  await pool.query(`DELETE FROM "ShortTermPeriod" WHERE "assetId" = ANY($1)`, [[BUILDING, REST]]);
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = ANY($1)`, [[BUILDING, REST]]);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" = $1`, [BUILDING]);
  await pool.query(`DELETE FROM "RestHouseDetails" WHERE "assetId" = $1`, [REST]);
  await pool.query(`DELETE FROM "Asset" WHERE id = ANY($1)`, [[BUILDING, REST]]);
}

type Row = {
  platform: string;
  reference: string;
  checkIn: string;
  checkOut: string;
  gross: string;
  commission: string;
  status: string;
  batch: boolean;
};
const bookings = () =>
  pool
    .query<Row>(
      `SELECT platform, reference, to_char("checkIn", 'YYYY-MM-DD') AS "checkIn",
              to_char("checkOut", 'YYYY-MM-DD') AS "checkOut", "grossAmount"::text AS gross,
              commission::text, status::text, "batchId" IS NOT NULL AS batch
       FROM "Booking" WHERE "assetId" = ANY($1) ORDER BY reference`,
      [[BUILDING, REST]],
    )
    .then((r) => r.rows);

async function upload(page: Page, name: string, buffer: Buffer, mimeType: string) {
  await page.goto(LIST);
  await page
    .getByTestId("import-upload-form")
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType, buffer });
  await page.getByTestId("import-upload-submit").click();
  await page.waitForURL(/\/short-term\/statements\/[^/]+$/);
  await expect(page.getByTestId("statement-preview")).toBeVisible();
  return page.url().split("/").pop()!;
}

const count = (page: Page, key: string) => page.getByTestId(`statement-count-${key}`).locator("dd");

test.beforeAll(async () => {
  const ref = await one<{ org: string; owner: string }>(
    `SELECT "organizationId" AS org, "ownerId" AS owner FROM "user" WHERE email = $1`,
    [email("owner")],
  );
  org = ref.org;
  await cleanUp();
  const manager = await userId(email("manager"));
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, name, type, "reviewStatus", "updatedAt")
     VALUES ($1, $3, $4, 'A-E2E-STM-B', 'عمارة الشقق المفروشة', 'BUILDING', 'APPROVED', now()),
            ($2, $3, $4, 'A-E2E-STM-R', 'استراحة الحجوزات', 'REST_HOUSE', 'APPROVED', now())`,
    [BUILDING, REST, org, ref.owner],
  );
  await pool.query(`INSERT INTO "BuildingDetails" ("assetId", "organizationId") VALUES ($1, $2)`, [
    BUILDING,
    org,
  ]);
  await pool.query(`INSERT INTO "RestHouseDetails" ("assetId", "organizationId") VALUES ($1, $2)`, [
    REST,
    org,
  ]);
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $4, $5, '1', 'APARTMENT', 'VACANT', now()),
            ($2, $4, $5, '2', 'APARTMENT', 'VACANT', now()),
            ($3, $4, $6, 'WHOLE', 'WHOLE_PROPERTY', 'VACANT', now())`,
    [...UNITS, org, BUILDING, REST],
  );
  for (const [i, unit] of UNITS.entries()) {
    await pool.query(
      `INSERT INTO "ShortTermPeriod" (id, "organizationId", "assetId", "unitId", "startDate", "createdById", "updatedAt")
       VALUES ($1, $2, $3, $4, '2027-01-01', $5, now())`,
      [`e2e-stm-p${i}`, org, unit === "e2e-stm-r" ? REST : BUILDING, unit, manager],
    );
  }
});

test.afterAll(cleanUp);

test("the template has our column names and no example rows", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager");
  const res = await page.request.get("/api/short-term/template");
  expect(res.status()).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await res.body()) as never);
  const sheet = book.worksheets[0];
  expect((sheet.getRow(1).values as unknown[]).slice(1)).toEqual([
    "رمز العقار",
    "رقم الوحدة",
    "المنصة",
    "رقم الحجز",
    "تاريخ الدخول",
    "تاريخ الخروج",
    "عدد الليالي",
    "المبلغ الإجمالي",
    "عمولة المنصة",
    "الحالة",
  ]);
  expect(sheet.rowCount).toBe(1);
});

test("a platform file is matched, previewed and confirmed; guest names are never kept", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  const csv = [
    "Listing,Confirmation code,Guest name,Start date,Nights,Earnings,Host fee,Status",
    `A-E2E-STM-R,HM-1,${GUEST},2027-01-03,3,900.00,135,Completed`,
    "A-E2E-NOPE,HM-9,ضيف ثان,2027-01-03,1,100,0,Completed",
    "A-E2E-STM-R,HM-2,ضيف ثالث,2027-01-05,2,500,75,Completed",
    "A-E2E-STM-R,HM-3,ضيف رابع,2027-01-10,2,600,90,Canceled by guest",
  ].join("\n");
  await upload(page, "e2e-stm-airbnb.csv", Buffer.from(csv), "text/csv");

  // Known headers are matched; the guest name column is not read.
  await expect(page.getByTestId("statement-missing")).toBeVisible();
  const select = (header: string) =>
    page.locator(`[data-testid="statement-mapping-row"][data-header="${header}"] select`);
  await expect(select("Confirmation code")).toHaveValue("reference");
  await expect(select("Nights")).toHaveValue("nights");
  await expect(select("Guest name")).toHaveValue("");
  // No cell from the file is shown on the matching screen.
  await expect(page.getByTestId("statement-mapping-form")).not.toContainText(GUEST);

  await select("Listing").selectOption("assetCode");
  await select("Start date").selectOption("checkIn");
  await select("Earnings").selectOption("gross");
  await select("Host fee").selectOption("commission");
  await page.getByTestId("statement-default-platform").fill("Airbnb");
  await page.getByTestId("statement-mapping-save").click();
  await expect(page.getByTestId("statement-missing")).toHaveCount(0);

  // The unknown status word is matched to "cancelled".
  const unknown = page.getByTestId("statement-unknown-statuses");
  await expect(unknown).toContainText("Canceled by guest");
  await unknown.locator("select").selectOption("CANCELLED");
  await page.getByTestId("statement-mapping-save").click();
  await expect(page.getByTestId("statement-unknown-statuses")).toHaveCount(0);

  await expect(count(page, "new")).toHaveText("2");
  await expect(count(page, "rejected")).toHaveText("2");
  const rejected = page.getByTestId("statement-rejected-row");
  await expect(rejected.nth(0)).toContainText("A-E2E-NOPE");
  await expect(rejected.nth(1)).toContainText("HM-1");
  await expect(page.getByTestId("statement-preview")).not.toContainText(GUEST);

  await page.getByTestId("statement-confirm").click();
  await expect(page.getByTestId("statement-report")).toBeVisible();
  await expect(page.getByTestId("statement-done")).toContainText("2");

  expect(await bookings()).toEqual([
    {
      platform: "Airbnb",
      reference: "HM-1",
      checkIn: "2027-01-03",
      checkOut: "2027-01-06",
      gross: "900.00",
      commission: "135.00",
      status: "CONFIRMED",
      batch: true,
    },
    {
      platform: "Airbnb",
      reference: "HM-3",
      checkIn: "2027-01-10",
      checkOut: "2027-01-12",
      gross: "600.00",
      commission: "90.00",
      status: "CANCELLED",
      batch: true,
    },
  ]);

  // The file is deleted; no guest name reached the database or the audit log.
  const batch = await one<{ removed: boolean; result: string }>(
    `SELECT "fileRemoved" AS removed, result::text FROM "StatementBatch" WHERE "fileName" = 'e2e-stm-airbnb.csv'`,
  );
  expect(batch.removed).toBe(true);
  expect(batch.result).not.toContain("ضيف");
  const leaked = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "AuditLog" WHERE "organizationId" = $1
     AND (coalesce(after::text, '') LIKE '%ضيف%' OR coalesce(before::text, '') LIKE '%ضيف%')`,
    [org],
  );
  expect(Number(leaked.n)).toBe(0);

  // The matching is remembered for the next statement.
  const mapping = await one<{ columns: Record<string, string | null> }>(
    `SELECT columns FROM "StatementMapping" WHERE "organizationId" = $1`,
    [org],
  );
  expect(mapping.columns).toMatchObject({ Listing: "assetCode", "Guest name": null });
});

test("our template replaces one booking, leaves one and adds one", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager");
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("الحجوزات");
  sheet.addRow([
    "رمز العقار",
    "رقم الوحدة",
    "المنصة",
    "رقم الحجز",
    "تاريخ الدخول",
    "تاريخ الخروج",
    "عدد الليالي",
    "المبلغ الإجمالي",
    "عمولة المنصة",
    "الحالة",
  ]);
  sheet.addRow([
    "A-E2E-STM-B",
    "1",
    "جاذر إن",
    "G-1",
    "2027-01-10",
    "2027-01-13",
    null,
    1500,
    225,
    "مؤكد",
  ]);
  sheet.addRow([
    "A-E2E-STM-R",
    null,
    "airbnb",
    "HM-1",
    "2027-01-03",
    "2027-01-07",
    null,
    1200,
    180,
    null,
  ]);
  sheet.addRow([
    "A-E2E-STM-R",
    null,
    "Airbnb",
    "HM-3",
    "2027-01-10",
    "2027-01-12",
    null,
    600,
    90,
    "ملغى",
  ]);
  const buffer = Buffer.from(await book.xlsx.writeBuffer());
  await upload(
    page,
    "e2e-stm-template.xlsx",
    buffer,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  await expect(page.getByTestId("statement-missing")).toHaveCount(0);
  await expect(count(page, "new")).toHaveText("1");
  await expect(count(page, "replace")).toHaveText("1");
  await expect(count(page, "unchanged")).toHaveText("1");
  await expect(
    page.locator('[data-testid="statement-accepted-row"][data-reference="HM-1"]'),
  ).toHaveAttribute("data-status", "replace");

  await page.getByTestId("statement-confirm").click();
  await expect(page.getByTestId("statement-report")).toBeVisible();
  const rows = await bookings();
  expect(rows.map((r) => [r.platform, r.reference, r.checkOut, r.gross])).toEqual([
    ["جاذر إن", "G-1", "2027-01-13", "1500.00"],
    ["Airbnb", "HM-1", "2027-01-07", "1200.00"],
    ["Airbnb", "HM-3", "2027-01-12", "600.00"],
  ]);
});

test("a cancelled upload saves nothing and its file is deleted", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager");
  const csv =
    "رمز العقار,رقم الوحدة,المنصة,رقم الحجز,تاريخ الدخول,عدد الليالي,المبلغ الإجمالي\nA-E2E-STM-B,2,جاذر إن,G-50,2027-02-01,2,400";
  await upload(page, "e2e-stm-cancel.csv", Buffer.from(csv), "text/csv");
  await expect(count(page, "new")).toHaveText("1");
  await page.getByTestId("statement-cancel").click();
  await page.waitForURL((u) => u.pathname === LIST);
  const batch = await one<{ status: string; removed: boolean }>(
    `SELECT status::text, "fileRemoved" AS removed FROM "StatementBatch" WHERE "fileName" = 'e2e-stm-cancel.csv'`,
  );
  expect(batch).toEqual({ status: "CANCELLED", removed: true });
  expect((await bookings()).map((r) => r.reference)).not.toContain("G-50");
});

test("only the manager of the same company can upload, match, confirm or cancel", async ({
  browser,
  baseURL,
}) => {
  const manager = await as(browser, baseURL!, "manager");
  const csv =
    "رمز العقار,رقم الوحدة,المنصة,رقم الحجز,تاريخ الدخول,عدد الليالي,المبلغ الإجمالي\nA-E2E-STM-B,2,جاذر إن,G-60,2027-02-01,2,400";
  const id = await upload(manager, "e2e-stm-roles.csv", Buffer.from(csv), "text/csv");
  const path = `${LIST}/${id}`;
  // The forms as the server sends them, before React takes over and drops
  // the hidden action fields a script would post.
  const plain = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    storageState: await manager.context().storageState(),
  });
  const html = await plain.newPage();
  await html.goto(path);
  const mapping = await formFields(html, '[data-testid="statement-mapping-form"]');
  const confirm = await formFields(html, '[data-testid="statement-confirm-form"]');
  const cancel = await formFields(html, '[data-testid="statement-cancel-form"]');
  await plain.close();
  expect(Object.keys(mapping).some((k) => k.startsWith("$ACTION"))).toBe(true);

  for (const role of ["owner", "finance", "agent", "reviewer", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "page:statements");
    await page.goto(LIST);
    await expect(page.getByTestId("access-denied")).toBeVisible();
    await page.goto(path);
    await expect(page.getByTestId("access-denied")).toBeVisible();
    expect(await deniedCount(uid, "page:statements")).toBe(before + 2);

    const upload = await page.request.post("/api/short-term/statements", {
      multipart: {
        file: { name: "e2e-stm-x.csv", mimeType: "text/csv", buffer: Buffer.from(csv) },
      },
    });
    expect(upload.status()).toBe(403);
    expect((await page.request.get("/api/short-term/template")).status()).toBe(403);

    for (const [action, fields] of [
      ["updateStatementMapping", mapping],
      ["confirmStatement", confirm],
      ["cancelStatement", cancel],
    ] as const) {
      const was = await deniedCount(uid, `action:${action}`);
      await postAction(page.request, path, fields, baseURL!);
      expect(await deniedCount(uid, `action:${action}`), `${role} ${action}`).toBe(was + 1);
    }
    await page.context().close();
  }

  // Another company's manager does not find the upload.
  const other = await as(browser, baseURL!, "manager", "b");
  await other.goto(path);
  await expect(other.getByTestId("statement-not-found")).toBeVisible();
  await postAction(other.request, path, confirm, baseURL!);
  await postAction(other.request, path, cancel, baseURL!);
  const batch = await one<{ status: string }>(
    `SELECT status::text FROM "StatementBatch" WHERE id = $1`,
    [id],
  );
  expect(batch.status).toBe("PREVIEW");
  expect((await bookings()).map((r) => r.reference)).not.toContain("G-60");

  // Cancelled by its own manager, so its file does not stay behind.
  await manager.goto(path);
  await manager.getByTestId("statement-cancel").click();
  await manager.waitForURL((u) => u.pathname === LIST);
});
