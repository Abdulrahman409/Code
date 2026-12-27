import { randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import {
  deniedCount,
  email,
  expect,
  formFields,
  freshIp,
  hydrated,
  one,
  pool,
  postAction,
  signIn,
  test,
  userId,
} from "../support/e2e";

/**
 * Owner access (after-pilot item 4, decided 17 December 2026): the portfolio
 * manager gives an owner a sign-in with a one-time temporary password, can
 * issue a new one, and can stop or restore access. Only within their own
 * organization, and only the portfolio manager.
 */

const PREFIX = "e2e-owner-access-";
const newEmail = () => `${PREFIX}${randomUUID().slice(0, 8)}@example.test`;

async function ownerOf(address: string) {
  return (
    await one<{ ownerId: string }>(`SELECT "ownerId" FROM "user" WHERE email = $1`, [address])
  ).ownerId;
}

async function accountOf(address: string) {
  return (
    await pool.query<{ active: boolean; role: string; ownerId: string; must: boolean }>(
      `SELECT active, role, "ownerId", "mustChangePassword" AS must FROM "user" WHERE email = $1`,
      [address],
    )
  ).rows[0];
}

async function newPage(browser: Browser, baseURL: string) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  return { context, page: await context.newPage() };
}

/** The manager gives access on the owner's access page; returns the temporary password. */
async function grant(page: Page, ownerId: string, address: string) {
  await page.goto(`/owners/${ownerId}/access`);
  const form = page.getByTestId("grant-access-form");
  await form.locator('input[name="name"]').fill("مالك تجريبي للاختبار");
  await form.locator('input[name="email"]').fill(address);
  await page.getByTestId("grant-access").click();
  const temp = page.getByTestId("temp-password");
  await expect(temp).toBeVisible();
  return (await temp.textContent())!.trim();
}

/** Tries the login form; true when it leaves the login page. */
async function canSignIn(page: Page, address: string, password: string) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(address);
  await page.locator('input[name="password"]').fill(password);
  await page.getByTestId("login-submit").click();
  const left = await page
    .waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  return left;
}

/** Removes the accounts these tests create. */
test.afterAll(async () => {
  const ids = (
    await pool.query<{ id: string }>(`SELECT id FROM "user" WHERE email LIKE $1`, [`${PREFIX}%`])
  ).rows.map((r) => r.id);
  if (ids.length === 0) return;
  await pool.query(`DELETE FROM "AuditLog" WHERE "userId" = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM "user" WHERE id = ANY($1)`, [ids]);
});

test("the manager gives an owner access; the owner changes the password and sees only their portfolio", async ({
  page,
  browser,
  baseURL,
}) => {
  const ownerId = await ownerOf(email("owner"));
  const address = newEmail();

  await signIn(page, email("manager"));
  await page.goto("/owners");
  const before = Number(
    await page.locator(`a[href="/owners/${ownerId}/access"]`).getAttribute("data-count"),
  );
  const temp = await grant(page, ownerId, address);
  expect(temp).toMatch(/^[A-Za-z2-9]{14}$/);
  await expect(
    page.locator(`[data-testid="owner-account"][data-email="${address}"]`),
  ).toContainText("بانتظار تغيير كلمة المرور");
  expect(await accountOf(address)).toEqual({ active: true, role: "OWNER", ownerId, must: true });
  await page.goto("/owners");
  await expect(page.locator(`a[href="/owners/${ownerId}/access"]`)).toHaveAttribute(
    "data-count",
    String(before + 1),
  );

  const { context, page: ownerPage } = await newPage(browser, baseURL!);
  await signIn(ownerPage, address, temp);
  await expect(ownerPage).toHaveURL(/\/change-password$/);
  await ownerPage.locator('input[name="currentPassword"]').fill(temp);
  await ownerPage.locator('input[name="newPassword"]').fill("New-Owner-Pass-1");
  await ownerPage.locator('input[name="confirmPassword"]').fill("New-Owner-Pass-1");
  await ownerPage.locator('button[type="submit"]').click();
  await expect(ownerPage.getByTestId("page-dashboard")).toBeVisible();

  const res = await ownerPage.request.get("/api/assets");
  expect(res.status()).toBe(200);
  const listed = ((await res.json()).assets as { code: string }[]).map((a) => a.code).sort();
  const own = (
    await pool.query<{ code: string }>(`SELECT code FROM "Asset" WHERE "ownerId" = $1`, [ownerId])
  ).rows.map((r) => r.code);
  expect(listed.length).toBeGreaterThan(0);
  expect(listed.every((code) => own.includes(code))).toBe(true);
  await context.close();
});

test("a new temporary password replaces the old one, and stopped access blocks sign-in", async ({
  page,
  browser,
  baseURL,
}) => {
  const ownerId = await ownerOf(email("owner"));
  const address = newEmail();
  await signIn(page, email("manager"));
  const first = await grant(page, ownerId, address);

  await page.reload();
  const row = page.locator(`[data-testid="owner-account"][data-email="${address}"]`);
  await row.getByTestId("reset-owner-password").getByRole("button").click();
  const second = (await row.getByTestId("temp-password").textContent())!.trim();
  expect(second).not.toBe(first);

  const one1 = await newPage(browser, baseURL!);
  expect(await canSignIn(one1.page, address, first)).toBe(false);
  expect(await canSignIn(one1.page, address, second)).toBe(true);
  await one1.context.close();

  await row.getByTestId("stop-access").click();
  await expect(row.getByTestId("account-status")).toHaveText("موقوف");
  expect((await accountOf(address)).active).toBe(false);
  const one2 = await newPage(browser, baseURL!);
  expect(await canSignIn(one2.page, address, second)).toBe(false);
  await one2.context.close();

  await row.getByTestId("restore-access").click();
  await expect(row.getByTestId("account-status")).not.toHaveText("موقوف");
  const one3 = await newPage(browser, baseURL!);
  expect(await canSignIn(one3.page, address, second)).toBe(true);
  await one3.context.close();
});

test("an email already used by another account is refused", async ({ page }) => {
  const ownerId = await ownerOf(email("owner"));
  await signIn(page, email("manager"));
  await page.goto(`/owners/${ownerId}/access`);
  const form = page.getByTestId("grant-access-form");
  await form.locator('input[name="name"]').fill("اسم");
  // An address of this company is named as taken.
  await form.locator('input[name="email"]').fill(email("finance"));
  await page.getByTestId("grant-access").click();
  await expect(form.getByRole("alert").last()).toHaveText("هذا البريد مستخدم لحساب آخر.");
  // Another company's address is refused without saying it exists there.
  await form.locator('input[name="name"]').fill("اسم");
  await form.locator('input[name="email"]').fill(email("finance", "b"));
  await page.getByTestId("grant-access").click();
  await expect(form.getByRole("alert").last()).toHaveText(
    "لا يمكن استخدام هذا البريد. أدخل بريدًا آخر.",
  );
  expect((await accountOf(email("finance", "b"))).role).toBe("FINANCE");
  expect((await accountOf(email("finance"))).role).toBe("FINANCE");
});

test("another organization's owner cannot be given access", async ({ page }) => {
  const ownerA = await ownerOf(email("owner"));
  const ownerB = await ownerOf(email("owner", "b"));
  const manager = await userId(email("manager"));
  const denied = await deniedCount(manager, "action:grantOwnerAccess");
  const address = newEmail();

  await signIn(page, email("manager"));
  await page.goto(`/owners/${ownerA}/access`);
  await hydrated(page, '[data-testid="grant-access-form"] input[name="ownerId"]');
  await page
    .locator('[data-testid="grant-access-form"] input[name="ownerId"]')
    .evaluate((el, id) => ((el as HTMLInputElement).value = id), ownerB);
  const form = page.getByTestId("grant-access-form");
  await form.locator('input[name="name"]').fill("اسم");
  await form.locator('input[name="email"]').fill(address);
  await page.getByTestId("grant-access").click();
  await expect(page.getByTestId("form-error")).toHaveText("العملية غير مسموح بها.");

  expect(await accountOf(address)).toBeUndefined();
  expect(await deniedCount(manager, "action:grantOwnerAccess")).toBe(denied + 1);
});

test("another organization's owner account cannot be reset or stopped", async ({
  page,
  baseURL,
}) => {
  const ownerA = await ownerOf(email("owner"));
  const ownerUserB = await userId(email("owner", "b"));
  const manager = await userId(email("manager"));
  const address = newEmail();

  await signIn(page, email("manager"));
  await grant(page, ownerA, address);
  await page.reload();
  const row = `[data-testid="owner-account"][data-email="${address}"]`;
  const reset = await formFields(page, `${row} [data-testid="reset-owner-password"]`);
  const stop = await formFields(page, `${row} [data-testid="set-owner-access"]`);

  const resetBefore = await deniedCount(manager, "action:resetOwnerPassword");
  const stopBefore = await deniedCount(manager, "action:setOwnerAccess");
  await postAction(
    page.request,
    `/owners/${ownerA}/access`,
    { ...reset, userId: ownerUserB },
    baseURL!,
  );
  await postAction(
    page.request,
    `/owners/${ownerA}/access`,
    { ...stop, userId: ownerUserB },
    baseURL!,
  );
  expect(await deniedCount(manager, "action:resetOwnerPassword")).toBe(resetBefore + 1);
  expect(await deniedCount(manager, "action:setOwnerAccess")).toBe(stopBefore + 1);
  expect(await accountOf(email("owner", "b"))).toMatchObject({ active: true, must: false });

  // A user of the same organization who is not an owner is refused too.
  const finance = await userId(email("finance"));
  await postAction(
    page.request,
    `/owners/${ownerA}/access`,
    { ...stop, userId: finance },
    baseURL!,
  );
  expect((await accountOf(email("finance"))).active).toBe(true);
});

for (const role of ["agent", "reviewer", "finance", "owner", "admin"] as const) {
  test(`${role} cannot open owner access or give access directly`, async ({ browser, baseURL }) => {
    const ownerId = await ownerOf(email("owner"));
    const manager = await newPage(browser, baseURL!);
    await signIn(manager.page, email("manager"));
    await manager.page.goto(`/owners/${ownerId}/access`);
    const fields = await formFields(manager.page, '[data-testid="grant-access-form"]');
    await manager.context.close();

    const other = await newPage(browser, baseURL!);
    await signIn(other.page, email(role));
    await other.page.goto(`/owners/${ownerId}/access`);
    await expect(other.page.getByTestId("access-denied")).toBeVisible();

    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:grantOwnerAccess");
    const address = newEmail();
    await postAction(
      other.page.request,
      `/owners/${ownerId}/access`,
      { ...fields, name: "اسم", email: address },
      baseURL!,
    );
    expect(await accountOf(address)).toBeUndefined();
    expect(await deniedCount(uid, "action:grantOwnerAccess")).toBe(before + 1);
    await other.context.close();
  });
}
