import {
  assetId,
  deniedCount,
  email,
  expect,
  formFields,
  hydrated,
  one,
  postAction,
  signIn,
  test,
  userId,
} from "../support/e2e";

/**
 * Server actions called directly: with another organization's IDs and with
 * a role that is not allowed. Each call must be refused, change nothing and
 * leave an ACCESS_DENIED entry in the audit log.
 */

const ASSIGN_FORM = '[data-testid="assign-agent-form"]';

async function agentOf(code: string) {
  return (
    await one<{ agentId: string | null }>(`SELECT "agentId" FROM "Asset" WHERE code = $1`, [code])
  ).agentId;
}

test("portfolio manager cannot assign another organization's asset", async ({ page }) => {
  const manager = await userId(email("manager"));
  const before = await deniedCount(manager, "action:assignAgent");
  const bBefore = await agentOf("B-BLD-001");

  await signIn(page, email("manager"));
  await page.goto(`/assets/${await assetId("A-BLD-001")}`);
  await hydrated(page, `${ASSIGN_FORM} input[name="assetId"]`);
  // Tamper with the hidden asset ID in the browser, then submit.
  await page
    .locator(`${ASSIGN_FORM} input[name="assetId"]`)
    .evaluate((el, id) => ((el as HTMLInputElement).value = id), await assetId("B-BLD-001"));
  await page.locator(`${ASSIGN_FORM} button[type="submit"]`).click();
  await expect(page.getByTestId("action-result")).toHaveText("العملية غير مسموح بها.");

  expect(await agentOf("B-BLD-001")).toBe(bBefore);
  expect(await deniedCount(manager, "action:assignAgent")).toBe(before + 1);
});

test("portfolio manager cannot assign another organization's agent", async ({ page }) => {
  const aBefore = await agentOf("A-WHS-001");
  const agentB = (
    await one<{ id: string }>(
      `SELECT a.id FROM "Agent" a JOIN "Organization" o ON o.id = a."organizationId" WHERE a.name = 'وكيل B1'`,
    )
  ).id;

  await signIn(page, email("manager"));
  await page.goto(`/assets/${await assetId("A-WHS-001")}`);
  await hydrated(page, `${ASSIGN_FORM} select[name="agentId"]`);
  await page.locator(`${ASSIGN_FORM} select[name="agentId"]`).evaluate((el, id) => {
    const option = document.createElement("option");
    option.value = id;
    el.appendChild(option);
    (el as HTMLSelectElement).value = id;
  }, agentB);
  await page.locator(`${ASSIGN_FORM} button[type="submit"]`).click();
  await expect(page.getByTestId("action-result")).toHaveText("العملية غير مسموح بها.");
  expect(await agentOf("A-WHS-001")).toBe(aBefore);
});

test("portfolio manager can assign within their organization", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto(`/assets/${await assetId("A-WHS-001")}`);
  await page.locator(`${ASSIGN_FORM} select[name="agentId"]`).selectOption({ label: "وكيل A1" });
  await page.locator(`${ASSIGN_FORM} button[type="submit"]`).click();
  await expect(page.getByTestId("action-result")).toHaveText("تم الحفظ.");
});

for (const role of ["agent", "reviewer", "finance", "owner", "admin"] as const) {
  test(`${role} calling the assign action directly is refused`, async ({ browser, baseURL }) => {
    // A portfolio manager loads the form so we can capture the action call.
    const managerContext = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": `10.200.1.${role.length}` },
    });
    const managerPage = await managerContext.newPage();
    await signIn(managerPage, email("manager"));
    const path = `/assets/${await assetId("A-BLD-001")}`;
    await managerPage.goto(path);
    const fields = await formFields(managerPage, ASSIGN_FORM);
    await managerContext.close();

    const otherContext = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": `10.200.2.${role.length}` },
    });
    const otherPage = await otherContext.newPage();
    await signIn(otherPage, email(role));
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:assignAgent");
    const agentBefore = await agentOf("A-BLD-001");

    // Point the assignment at the other agent, then replay it as this role.
    const agent2 = (await one<{ id: string }>(`SELECT id FROM "Agent" WHERE name = 'وكيل A2'`)).id;
    await postAction(otherPage.request, path, { ...fields, agentId: agent2 }, baseURL!);

    expect(await agentOf("A-BLD-001")).toBe(agentBefore);
    expect(await deniedCount(uid, "action:assignAgent")).toBe(before + 1);
    await otherContext.close();
  });
}

test("a non-admin calling the password reset action directly is refused", async ({
  browser,
  baseURL,
}) => {
  const adminContext = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": "10.201.1.1" },
  });
  const adminPage = await adminContext.newPage();
  await signIn(adminPage, email("admin"));
  await adminPage.goto("/admin/users");
  const target = email("owner");
  const fields = await formFields(
    adminPage,
    `[data-testid="user-row-${target}"] [data-testid="reset-password"]`,
  );
  await adminContext.close();

  const managerContext = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": "10.201.1.2" },
  });
  const managerPage = await managerContext.newPage();
  await signIn(managerPage, email("manager"));
  const manager = await userId(email("manager"));
  const before = await deniedCount(manager, "action:resetPassword");
  await postAction(managerPage.request, "/admin/users", fields, baseURL!);

  const row = await one<{ mustChangePassword: boolean }>(
    `SELECT "mustChangePassword" FROM "user" WHERE email = $1`,
    [target],
  );
  expect(row.mustChangePassword).toBe(false);
  expect(await deniedCount(manager, "action:resetPassword")).toBe(before + 1);
  await managerContext.close();
});

test("an admin cannot reset a password in another organization", async ({ page, baseURL }) => {
  await signIn(page, email("admin"));
  await page.goto("/admin/users");
  const fields = await formFields(
    page,
    `[data-testid="user-row-${email("owner")}"] [data-testid="reset-password"]`,
  );
  const target = email("owner", "b");
  const admin = await userId(email("admin"));
  const before = await deniedCount(admin, "action:resetPassword");

  await postAction(
    page.request,
    "/admin/users",
    { ...fields, userId: await userId(target) },
    baseURL!,
  );

  const row = await one<{ mustChangePassword: boolean }>(
    `SELECT "mustChangePassword" FROM "user" WHERE email = $1`,
    [target],
  );
  expect(row.mustChangePassword).toBe(false);
  expect(await deniedCount(admin, "action:resetPassword")).toBe(before + 1);
});
