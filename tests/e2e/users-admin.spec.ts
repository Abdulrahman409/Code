import type { Browser } from "@playwright/test";
import {
  deniedCount,
  email,
  expect,
  formFields,
  freshIp,
  one,
  postAction,
  signIn,
  test,
  userId,
  type RoleKey,
} from "../support/e2e";

/**
 * Pilot preparation: the admin adds the company's users (a one-time password
 * passed on in person) and stops or restores their sign-in. Users are never
 * deleted. Other roles and other organizations' admins are refused, also when
 * the actions are called directly.
 */

test.describe.configure({ mode: "serial" });

const stamp = Date.now();
const reviewerEmail = `new-reviewer-${stamp}@example.test`;
const agentEmail = `new-agent-${stamp}@example.test`;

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

async function addUser(
  browser: Browser,
  baseURL: string,
  name: string,
  address: string,
  role: string,
) {
  const admin = await as(browser, baseURL, "admin");
  await admin.goto("/admin/users");
  const form = admin.getByTestId("add-user-form");
  await form.locator('input[name="name"]').fill(name);
  await form.locator('input[name="email"]').fill(address);
  await form.locator('select[name="role"]').selectOption(role);
  await admin.getByTestId("add-user").click();
  return admin;
}

async function loginFails(browser: Browser, baseURL: string, address: string, password: string) {
  const context = await browser.newContext({
    baseURL,
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(address);
  await page.locator('input[name="password"]').fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  await context.close();
}

let reviewerPassword = "";

test("the admin adds a reviewer, who must change the one-time password at first sign-in", async ({
  browser,
  baseURL,
}) => {
  const admin = await addUser(browser, baseURL!, "مراجع جديد", reviewerEmail, "REVIEWER");
  const shown = admin.getByTestId("new-user-password");
  await expect(shown).toBeVisible();
  reviewerPassword = (await shown.textContent())!.trim();
  expect(reviewerPassword).toMatch(/^[A-Za-z2-9]{14}$/);
  await expect(admin.getByTestId(`user-row-${reviewerEmail}`)).toBeVisible();

  const row = await one<{ role: string; mustChangePassword: boolean; organizationId: string }>(
    `SELECT role, "mustChangePassword", "organizationId" FROM "user" WHERE email = $1`,
    [reviewerEmail],
  );
  const adminOrg = await one<{ organizationId: string }>(
    `SELECT "organizationId" FROM "user" WHERE email = $1`,
    [email("admin")],
  );
  expect(row.role).toBe("REVIEWER");
  expect(row.mustChangePassword).toBe(true);
  expect(row.organizationId).toBe(adminOrg.organizationId);

  const context = await browser.newContext({
    baseURL,
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, reviewerEmail, reviewerPassword);
  await expect(page).toHaveURL(/\/change-password$/);
  await page.locator('input[name="currentPassword"]').fill(reviewerPassword);
  await page.locator('input[name="newPassword"]').fill("New-Reviewer-Pass-1");
  await page.locator('input[name="confirmPassword"]').fill("New-Reviewer-Pass-1");
  await page.locator('button[type="submit"]').click();
  await expect(page).not.toHaveURL(/\/change-password$/);
  reviewerPassword = "New-Reviewer-Pass-1";
  await context.close();
});

test("adding an agent also creates the agent record under the same name", async ({
  browser,
  baseURL,
}) => {
  const admin = await addUser(browser, baseURL!, "وكيل جديد", agentEmail, "AGENT");
  await expect(admin.getByTestId("new-user-password")).toBeVisible();
  const row = await one<{ agentId: string | null; organizationId: string }>(
    `SELECT "agentId", "organizationId" FROM "user" WHERE email = $1`,
    [agentEmail],
  );
  expect(row.agentId).not.toBeNull();
  const agent = await one<{ name: string; organizationId: string }>(
    `SELECT name, "organizationId" FROM "Agent" WHERE id = $1`,
    [row.agentId],
  );
  expect(agent.name).toBe("وكيل جديد");
  expect(agent.organizationId).toBe(row.organizationId);
});

test("an email already in use is refused", async ({ browser, baseURL }) => {
  const admin = await addUser(browser, baseURL!, "مكرر", email("manager", "b"), "FINANCE");
  await expect(admin.getByTestId("new-user-password")).toHaveCount(0);
  await expect(admin.getByTestId("add-user-form").locator('[aria-invalid="true"]')).toHaveCount(1);
  const n = await one<{ n: string }>(`SELECT count(*) AS n FROM "user" WHERE email = $1`, [
    email("manager", "b"),
  ]);
  expect(Number(n.n)).toBe(1);
});

test("stopping a user blocks sign-in, and restoring lets them back in", async ({
  browser,
  baseURL,
}) => {
  const admin = await as(browser, baseURL!, "admin");
  await admin.goto("/admin/users");
  const row = admin.getByTestId(`user-row-${reviewerEmail}`);
  await row.getByTestId("stop-user").click();
  await expect(row.getByTestId("user-stopped")).toBeVisible();
  await loginFails(browser, baseURL!, reviewerEmail, reviewerPassword);

  await row.getByTestId("restore-user").click();
  await expect(row.getByTestId("user-stopped")).toHaveCount(0);
  const context = await browser.newContext({
    baseURL,
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, reviewerEmail, reviewerPassword);
  await expect(page).not.toHaveURL(/\/login/);
  await context.close();
});

test("the admin cannot stop their own sign-in", async ({ browser, baseURL }) => {
  const admin = await as(browser, baseURL!, "admin");
  await admin.goto("/admin/users");
  await expect(
    admin.getByTestId(`user-row-${email("admin")}`).getByTestId("set-user-active"),
  ).toHaveCount(0);

  const fields = await formFields(
    admin,
    `[data-testid="user-row-${reviewerEmail}"] [data-testid="set-user-active"]`,
  );
  const self = await userId(email("admin"));
  const before = await deniedCount(self, "action:setUserActive");
  await postAction(admin.request, "/admin/users", { ...fields, userId: self }, baseURL!);
  expect(await deniedCount(self, "action:setUserActive")).toBe(before + 1);
  const row = await one<{ active: boolean }>(`SELECT active FROM "user" WHERE id = $1`, [self]);
  expect(row.active).toBe(true);
});

test("other roles cannot add users, even by calling the action directly", async ({
  browser,
  baseURL,
}) => {
  const admin = await as(browser, baseURL!, "admin");
  await admin.goto("/admin/users");
  const form = admin.getByTestId("add-user-form");
  await form.locator('input[name="name"]').fill("دخيل");
  await form.locator('input[name="email"]').fill(`intruder-${stamp}@example.test`);
  await form.locator('select[name="role"]').selectOption("ADMIN");
  const fields = await formFields(admin, '[data-testid="add-user-form"]');

  for (const role of ["manager", "agent", "reviewer", "finance"] as RoleKey[]) {
    const page = await as(browser, baseURL!, role);
    await page.goto("/admin/users");
    await expect(page.getByTestId("add-user-form")).toHaveCount(0);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:addUser");
    await postAction(page.request, "/admin/users", fields, baseURL!);
    expect(await deniedCount(uid, "action:addUser")).toBe(before + 1);
  }
  const n = await one<{ n: string }>(`SELECT count(*) AS n FROM "user" WHERE email = $1`, [
    `intruder-${stamp}@example.test`,
  ]);
  expect(Number(n.n)).toBe(0);
});

test("another company's admin cannot stop this company's users", async ({ browser, baseURL }) => {
  const adminA = await as(browser, baseURL!, "admin");
  await adminA.goto("/admin/users");
  const fields = await formFields(
    adminA,
    `[data-testid="user-row-${reviewerEmail}"] [data-testid="set-user-active"]`,
  );

  const adminB = await as(browser, baseURL!, "admin", "b");
  await adminB.goto("/admin/users");
  await expect(adminB.getByTestId(`user-row-${reviewerEmail}`)).toHaveCount(0);
  const uid = await userId(email("admin", "b"));
  const before = await deniedCount(uid, "action:setUserActive");
  await postAction(adminB.request, "/admin/users", fields, baseURL!);
  expect(await deniedCount(uid, "action:setUserActive")).toBe(before + 1);
  const row = await one<{ active: boolean }>(`SELECT active FROM "user" WHERE email = $1`, [
    reviewerEmail,
  ]);
  expect(row.active).toBe(true);
});
