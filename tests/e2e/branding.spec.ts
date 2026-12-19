import type { Browser } from "@playwright/test";
import ExcelJS from "exceljs";
import {
  deniedCount,
  email,
  expect,
  freshIp,
  one,
  pool,
  signIn,
  test,
  userId,
  type RoleKey,
} from "../support/e2e";
import { PDF, PNG } from "../support/files";

/**
 * Company identity (after-pilot item 4, decided 17 December 2026): the admin
 * uploads a logo; every user of the company, owners included, sees the
 * company's name and logo in the menu and on printed reports, and Excel
 * files carry the name. Nobody outside the company can fetch the logo.
 */

async function as(browser: Browser, baseURL: string, role: RoleKey, org: "a" | "b" = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org));
  return { context, page };
}

async function orgOf(role: RoleKey, org: "a" | "b" = "a") {
  return await one<{ id: string; name: string }>(
    `SELECT o.id, o.name FROM "Organization" o JOIN "user" u ON u."organizationId" = o.id WHERE u.email = $1`,
    [email(role, org)],
  );
}

test.afterEach(async () => {
  await pool.query(
    `UPDATE "Organization" SET logo = NULL, "logoMime" = NULL, "logoUpdatedAt" = NULL`,
  );
});

test("the admin uploads a logo; the owner sees the company in the menu, on print and in Excel", async ({
  browser,
  baseURL,
}) => {
  const org = await orgOf("admin");
  const admin = await as(browser, baseURL!, "admin");
  await admin.page.goto("/settings");
  await expect(admin.page.getByTestId("no-logo")).toBeVisible();
  await admin.page
    .getByTestId("logo-file")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await admin.page.getByTestId("logo-upload").click();
  await expect(admin.page.getByTestId("logo-result")).toHaveText("حُفظ الشعار.");
  await expect(admin.page.getByTestId("logo-preview")).toBeVisible();
  await admin.context.close();

  // The audit log records the change by size, never the file itself.
  const audit = await one<{ after: Record<string, unknown> }>(
    `SELECT after FROM "AuditLog" WHERE entity = 'Organization' AND "entityId" = $1 AND action = 'UPDATE' ORDER BY "createdAt" DESC LIMIT 1`,
    [org.id],
  );
  expect(audit.after.logo).toBe(`[file, ${PNG.length} bytes]`);

  const owner = await as(browser, baseURL!, "owner");
  await owner.page.goto("/dashboard");
  await expect(owner.page.getByTestId("brand-name")).toHaveText(org.name);
  const logo = owner.page.getByTestId("brand-logo");
  await expect(logo).toBeVisible();
  const src = (await logo.getAttribute("src"))!;
  const res = await owner.page.request.get(src);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
  expect(Buffer.from(await res.body()).equals(PNG)).toBe(true);

  // Printed reports carry the company in their letterhead (design gap D20).
  await owner.page.emulateMedia({ media: "print" });
  const head = owner.page.getByTestId("print-letterhead");
  await expect(head).toBeVisible();
  await expect(head).toContainText(org.name);
  await expect(head.locator("img")).toBeVisible();
  await owner.page.emulateMedia({ media: "screen" });
  await expect(head).toBeHidden();

  // Other pages keep the plain company line when printed.
  await owner.page.goto("/assets");
  await owner.page.emulateMedia({ media: "print" });
  await expect(owner.page.getByTestId("print-brand")).toBeVisible();
  await expect(owner.page.getByTestId("print-brand")).toContainText(org.name);
  await expect(owner.page.getByTestId("print-brand").locator("img")).toBeVisible();
  await owner.page.emulateMedia({ media: "screen" });
  await expect(owner.page.getByTestId("print-brand")).toBeHidden();

  const excel = await owner.page.request.get("/api/export/dashboard");
  expect(excel.status()).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await excel.body()) as unknown as ExcelJS.Buffer);
  for (const sheet of book.worksheets) {
    expect(sheet.getCell(2, 1).value).toBe(org.name);
  }
  await owner.context.close();
});

test("another company's users cannot fetch the logo, and signed-out visitors are refused", async ({
  browser,
  baseURL,
  request,
}) => {
  await pool.query(
    `UPDATE "Organization" SET logo = $2, "logoMime" = 'image/png', "logoUpdatedAt" = now() WHERE id = $1`,
    [(await orgOf("admin")).id, PNG],
  );
  const b = await as(browser, baseURL!, "owner", "b");
  await b.page.goto("/dashboard");
  await expect(b.page.getByTestId("brand-name")).toHaveText((await orgOf("owner", "b")).name);
  await expect(b.page.getByTestId("brand-logo")).toHaveCount(0);
  // The logo address names no company; B's users get B's logo, and B has none.
  expect((await b.page.request.get("/api/branding/logo")).status()).toBe(404);
  await b.context.close();

  expect((await request.get("/api/branding/logo")).status()).toBe(401);
});

test("a file that is not an image, or is too large, is refused", async ({ browser, baseURL }) => {
  const admin = await as(browser, baseURL!, "admin");
  await admin.page.goto("/settings");
  await admin.page
    .getByTestId("logo-file")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PDF });
  await admin.page.getByTestId("logo-upload").click();
  await expect(admin.page.getByTestId("logo-result")).toHaveText(
    "نوع الملف غير مقبول. استخدم PNG أو JPEG أو WebP.",
  );

  const big = Buffer.concat([PNG, Buffer.alloc(210 * 1024)]);
  await admin.page
    .getByTestId("logo-file")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: big });
  await admin.page.getByTestId("logo-upload").click();
  await expect(admin.page.getByTestId("logo-result")).toHaveText("الملف أكبر من 200 كيلوبايت.");

  const org = await one<{ logo: Buffer | null }>(`SELECT logo FROM "Organization" WHERE id = $1`, [
    (await orgOf("admin")).id,
  ]);
  expect(org.logo).toBeNull();
  await admin.context.close();
});

for (const role of ["owner", "manager", "agent", "reviewer", "finance"] as const) {
  test(`${role} cannot upload or remove the logo`, async ({ browser, baseURL }) => {
    const orgId = (await orgOf(role)).id;
    await pool.query(
      `UPDATE "Organization" SET logo = $2, "logoMime" = 'image/png', "logoUpdatedAt" = now() WHERE id = $1`,
      [orgId, PNG],
    );
    const { context, page } = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const up = await deniedCount(uid, "route:branding.upload");
    const rm = await deniedCount(uid, "route:branding.remove");

    const post = await page.request.post("/api/branding/logo", {
      multipart: { file: { name: "x.png", mimeType: "image/png", buffer: PNG } },
    });
    expect(post.status()).toBe(403);
    expect((await page.request.delete("/api/branding/logo")).status()).toBe(403);
    // Every role of the company may see the logo.
    expect((await page.request.get("/api/branding/logo")).status()).toBe(200);

    expect(await deniedCount(uid, "route:branding.upload")).toBe(up + 1);
    expect(await deniedCount(uid, "route:branding.remove")).toBe(rm + 1);
    const org = await one<{ logo: Buffer | null }>(
      `SELECT logo FROM "Organization" WHERE id = $1`,
      [orgId],
    );
    expect(org.logo).not.toBeNull();
    await context.close();
  });
}

test("the admin removes the logo", async ({ browser, baseURL }) => {
  await pool.query(
    `UPDATE "Organization" SET logo = $2, "logoMime" = 'image/png', "logoUpdatedAt" = now() WHERE id = $1`,
    [(await orgOf("admin")).id, PNG],
  );
  const admin = await as(browser, baseURL!, "admin");
  await admin.page.goto("/settings");
  await admin.page.getByTestId("logo-remove").click();
  await expect(admin.page.getByTestId("logo-result")).toHaveText("أُزيل الشعار.");
  await expect(admin.page.getByTestId("no-logo")).toBeVisible();
  await expect(admin.page.getByTestId("brand-logo")).toHaveCount(0);
  await admin.context.close();
});
