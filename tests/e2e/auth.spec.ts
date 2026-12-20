import {
  deniedCount,
  email,
  expect,
  formFields,
  freshIp,
  one,
  PASSWORD,
  pool,
  postAction,
  signIn,
  test,
  userId,
} from "../support/e2e";

async function auditCount(action: string, address: string) {
  const row = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "AuditLog" l JOIN "user" u ON u.id = l."userId"
     WHERE l.action = $1 AND u.email = $2`,
    [action, address],
  );
  return Number(row.n);
}

test("sign-in is limited per account, and failures are logged", async ({ playwright, baseURL }) => {
  const ip = freshIp();
  const api = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { "x-forwarded-for": ip, Origin: baseURL! },
  });
  const target = email("reviewer", "b");
  const failedBefore = await auditCount("SIGN_IN_FAILED", target);

  const statuses: number[] = [];
  for (let i = 0; i < 6; i++) {
    const res = await api.post("/api/auth/sign-in/email", {
      data: { email: target, password: "wrong-password-123" },
    });
    statuses.push(res.status());
  }
  expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
  expect(statuses[5]).toBe(429);

  // Even the right password is refused for this account until the window
  // passes, from this address or any other.
  const blocked = await api.post("/api/auth/sign-in/email", {
    data: { email: target, password: PASSWORD },
  });
  expect(blocked.status()).toBe(429);
  const elsewhere = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { "x-forwarded-for": freshIp(), Origin: baseURL! },
  });
  const moved = await elsewhere.post("/api/auth/sign-in/email", {
    data: { email: target, password: PASSWORD },
  });
  expect(moved.status()).toBe(429);
  await elsewhere.dispose();
  // Refused tries are not counted as more failures.
  expect(await auditCount("SIGN_IN_FAILED", target)).toBe(failedBefore + 5);

  // A colleague behind the same address (one office, one address) still signs in.
  const colleague = await api.post("/api/auth/sign-in/email", {
    data: { email: email("finance", "a"), password: PASSWORD },
  });
  expect(colleague.status()).toBe(200);
  await api.dispose();

  // Let the window pass for the next tests.
  await pool.query(
    `UPDATE "AuditLog" SET "createdAt" = "createdAt" - interval '10 minutes'
     WHERE action = 'SIGN_IN_FAILED' AND "entityId" = $1`,
    [await userId(target)],
  );
});

test("admin reset issues a temporary password that must be changed at next sign-in", async ({
  browser,
}) => {
  const target = email("finance", "b");

  // Admin of organization B resets the finance user's password.
  const adminContext = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const adminPage = await adminContext.newPage();
  await signIn(adminPage, email("admin", "b"));
  await adminPage.goto("/admin/users");
  const row = adminPage.getByTestId(`user-row-${target}`);
  await row.getByTestId("reset-password-button").click();
  const temp = await row.getByTestId("temp-password").getAttribute("data-password");
  expect(temp).toMatch(/^[A-Za-z2-9]{14}$/);
  await adminContext.close();

  // The old password no longer works.
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": freshIp() } });
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(target);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.getByTestId("login-submit").click();
  await expect(page.getByRole("alert")).toBeVisible();

  // With the temporary password the user is held on the change-password page.
  await signIn(page, target, temp!);
  await expect(page).toHaveURL(/\/change-password$/);
  // The holder is shown the reset and that nobody used the temporary password before them.
  await expect(page.getByTestId("trail-reset")).toBeVisible();
  await expect(page.getByTestId("trail-warning")).toHaveCount(0);
  const marked = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "AuditLog"
     WHERE action = 'SIGN_IN' AND "entityId" = $1 AND after->>'temporaryPassword' = 'true'`,
    [await userId(target)],
  );
  expect(marked.n).toBe("1");
  // A second sign-in with the temporary password is called out to whoever signs in next.
  const second = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": freshIp() } });
  const secondPage = await second.newPage();
  await signIn(secondPage, target, temp!);
  await expect(secondPage.getByTestId("trail-warning")).toBeVisible();
  await expect(secondPage.getByTestId("trail-previous")).toBeVisible();
  await second.close();
  await page.goto("/reports");
  await expect(page).toHaveURL(/\/change-password$/);
  const api = await page.request.get("/api/assets");
  expect(api.status()).toBe(403);
  expect(await api.json()).toEqual({ error: "password_change_required" });

  await page.locator('input[name="currentPassword"]').fill(temp!);
  await page.locator('input[name="newPassword"]').fill("New-Finance-Pass-1");
  await page.locator('input[name="confirmPassword"]').fill("New-Finance-Pass-1");
  await page.locator('button[type="submit"]').click();
  await expect(page.getByTestId("page-assets")).toBeVisible();
  expect((await page.request.get("/api/assets")).status()).toBe(200);
  await context.close();

  expect(await auditCount("PASSWORD_RESET", email("admin", "b"))).toBeGreaterThanOrEqual(1);
  expect(await auditCount("PASSWORD_CHANGED", target)).toBe(1);
  expect(await auditCount("SIGN_IN", target)).toBeGreaterThanOrEqual(2);
});

test("a user cannot rename themself through the sign-in service", async ({ page, baseURL }) => {
  const address = email("finance", "a");
  await signIn(page, address);
  const before = await one<{ name: string }>(`SELECT name FROM "user" WHERE email = $1`, [address]);
  const res = await page.request.post("/api/auth/update-user", {
    data: { name: "اسم آخر" },
    headers: { Origin: baseURL! },
  });
  expect(res.status()).toBe(403);
  expect(
    await one<{ name: string }>(`SELECT name FROM "user" WHERE email = $1`, [address]),
  ).toEqual(before);
});

test("a password changed through the sign-in service directly is logged too", async ({
  page,
  baseURL,
}) => {
  const address = email("finance", "a");
  await signIn(page, address);
  const before = await auditCount("PASSWORD_CHANGED", address);
  const there = await page.request.post("/api/auth/change-password", {
    data: { currentPassword: PASSWORD, newPassword: "Another-Pass-2027" },
    headers: { Origin: baseURL! },
  });
  expect(there.status()).toBe(200);
  expect(await auditCount("PASSWORD_CHANGED", address)).toBe(before + 1);
  // Put the seed password back for the other tests.
  const back = await page.request.post("/api/auth/change-password", {
    data: { currentPassword: "Another-Pass-2027", newPassword: PASSWORD },
    headers: { Origin: baseURL! },
  });
  expect(back.status()).toBe(200);
});

test("sign-in and sign-out are logged", async ({ page }) => {
  const address = email("owner", "b");
  const inBefore = await auditCount("SIGN_IN", address);
  const outBefore = await auditCount("SIGN_OUT", address);
  await signIn(page, address);
  await page.getByRole("button", { name: "تسجيل الخروج" }).click();
  await page.waitForURL(/\/login$/);
  expect(await auditCount("SIGN_IN", address)).toBe(inBefore + 1);
  expect(await auditCount("SIGN_OUT", address)).toBe(outBefore + 1);
});

test("the sign-in page shows the brand, can reveal the password and explains a failed sign-in", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByTestId("page-login")).toBeVisible();
  await expect(page.getByTestId("page-login")).toContainText("منصة ضبط المحفظة العقارية");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("تسجيل الدخول إلى محفظتك");

  const password = page.locator('input[name="password"]');
  await page.fill('input[name="email"]', email("manager"));
  await password.fill("not-the-password");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByTestId("toggle-password").click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(page.getByTestId("toggle-password")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("toggle-password").click();
  await expect(password).toHaveAttribute("type", "password");

  await page.getByTestId("login-submit").click();
  await expect(page.locator("form [role=alert]")).toHaveText(
    "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  );
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId("login-submit")).toBeEnabled();
});

test("an admin cannot reset their own password on the users page", async ({ page, baseURL }) => {
  const self = email("admin");
  await signIn(page, self);
  await page.goto("/admin/users");
  const own = page.getByTestId(`user-row-${self}`);
  await expect(own.getByTestId("own-password")).toHaveAttribute("href", "/change-password");
  await expect(own.getByRole("button")).toHaveCount(0);

  // Calling the action directly with their own id is refused and logged.
  const fields = await formFields(
    page,
    `[data-testid="user-row-${email("finance")}"] [data-testid="reset-password"]`,
  );
  const uid = await userId(self);
  const before = await deniedCount(uid, "action:resetPassword");
  await postAction(page.request, "/admin/users", { ...fields, userId: uid }, baseURL!);
  expect(await deniedCount(uid, "action:resetPassword")).toBe(before + 1);
  const row = await one<{ must: boolean }>(
    `SELECT "mustChangePassword" AS must FROM "user" WHERE id = $1`,
    [uid],
  );
  expect(row.must).toBe(false);
});
