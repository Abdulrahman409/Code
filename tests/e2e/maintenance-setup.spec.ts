import type { Browser } from "@playwright/test";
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
 * Maintenance setup (after-pilot item 1, step 1): the approval limit and the
 * job types. The admin sets them in Settings (the manager gets them on the
 * maintenance page in step 2); other roles and other companies are refused.
 */

const NEW_TYPE = "e2e-mnt-نوع-اختبار";

async function pageFor(
  browser: Browser,
  baseURL: string | undefined,
  role: RoleKey,
  org: "a" | "b" = "a",
) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org));
  return page;
}

const ORG_A = `(SELECT "organizationId" FROM "Asset" WHERE code = 'A-BLD-001')`;

async function limitNow() {
  const row = await one<{ value: string }>(
    `SELECT value::numeric(14,2)::text AS value FROM "Setting"
       WHERE key = 'MAINTENANCE_APPROVAL_LIMIT' AND "organizationId" = ${ORG_A}`,
  );
  return row.value;
}

test.beforeAll(async () => {
  await pool.query(`DELETE FROM "JobType" WHERE name LIKE 'e2e-mnt-%'`);
  await pool.query(`UPDATE "Setting" SET value = '5000' WHERE key = 'MAINTENANCE_APPROVAL_LIMIT'`);
});

test.afterAll(async () => {
  await pool.query(`DELETE FROM "JobType" WHERE name LIKE 'e2e-mnt-%'`);
  await pool.query(`UPDATE "Setting" SET value = '5000' WHERE key = 'MAINTENANCE_APPROVAL_LIMIT'`);
});

test("the admin sets the approval limit and keeps the job types in Settings", async ({
  browser,
  baseURL,
}) => {
  const admin = await pageFor(browser, baseURL, "admin");
  await admin.goto("/settings");
  const setup = admin.getByTestId("maintenance-setup");
  await expect(setup).toBeVisible();

  // The seeded limit shows, and a bad amount is refused.
  const limitInput = setup.locator('input[name="limit"]');
  await expect(limitInput).toHaveValue("5000.00");
  await limitInput.fill("12.345");
  await admin.getByTestId("approval-limit-save").click();
  await expect(admin.getByTestId("approval-limit-form").getByTestId("form-error")).toBeVisible();
  expect(await limitNow()).toBe("5000.00");

  await admin.getByTestId("approval-limit-form").locator('input[name="limit"]').fill("7500.50");
  await admin.getByTestId("approval-limit-save").click();
  await expect(admin.getByTestId("approval-limit-saved")).toBeVisible();
  expect(await limitNow()).toBe("7500.50");

  // The seeded job types are listed; a new one is added, then switched off.
  await expect(admin.getByTestId("job-type-row")).toHaveCount(6);
  await admin.getByTestId("job-type-add").locator('input[name="name"]').fill(NEW_TYPE);
  await admin.getByTestId("job-type-add-save").click();
  const row = admin.locator(`[data-testid="job-type-row"][data-name="${NEW_TYPE}"]`);
  await expect(row).toBeVisible();

  // The same name again is refused.
  await admin.getByTestId("job-type-add").locator('input[name="name"]').fill(NEW_TYPE);
  await admin.getByTestId("job-type-add-save").click();
  await expect(
    admin.getByTestId("job-type-add").locator('input[name="name"][aria-invalid="true"]'),
  ).toBeVisible();

  await row.getByTestId("job-type-active").uncheck();
  await row.getByTestId("job-type-save").click();
  await expect(row.getByRole("status")).toBeVisible();
  const saved = await one<{ active: boolean; n: number }>(
    `SELECT bool_and(active) AS active, count(*)::int AS n FROM "JobType" WHERE name = $1`,
    [NEW_TYPE],
  );
  expect(saved).toEqual({ active: false, n: 1 });

  // Nothing was deleted: switching off keeps the row.
  await admin.context().close();
});

test("other roles cannot change the limit or the job types", async ({ browser, baseURL }) => {
  const admin = await pageFor(browser, baseURL, "admin");
  await admin.goto("/settings");
  const limitFields = {
    ...(await formFields(admin, '[data-testid="approval-limit-form"]')),
    limit: "1",
  };
  const typeFields = {
    ...(await formFields(admin, '[data-testid="job-type-add"]')),
    name: "e2e-mnt-ممنوع",
  };
  await admin.context().close();
  const before = await limitNow();

  for (const role of ["agent", "finance", "owner", "reviewer"] as const) {
    const page = await pageFor(browser, baseURL, role);
    const uid = await userId(email(role));
    const limitDenied = await deniedCount(uid, "action:updateApprovalLimit");
    const typeDenied = await deniedCount(uid, "action:saveJobType");
    await postAction(page.request, "/settings", limitFields, baseURL!);
    await postAction(page.request, "/settings", typeFields, baseURL!);
    expect(await deniedCount(uid, "action:updateApprovalLimit"), role).toBe(limitDenied + 1);
    expect(await deniedCount(uid, "action:saveJobType"), role).toBe(typeDenied + 1);
    await page.context().close();
  }
  expect(await limitNow()).toBe(before);
  const made = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "JobType" WHERE name = 'e2e-mnt-ممنوع'`,
  );
  expect(made.n).toBe(0);
});

test("another company's job type cannot be changed", async ({ browser, baseURL }) => {
  const target = await one<{ id: string; name: string }>(
    `SELECT id, name FROM "JobType" WHERE "organizationId" = ${ORG_A} ORDER BY "sortOrder" LIMIT 1`,
  );
  const adminB = await pageFor(browser, baseURL, "admin", "b");
  await adminB.goto("/settings");
  const fields = {
    ...(await formFields(adminB, '[data-testid="job-type-add"]')),
    id: target.id,
    name: "e2e-mnt-اختراق",
    active: "on",
  };
  const uid = await userId(email("admin", "b"));
  const before = await deniedCount(uid, "action:saveJobType");
  await postAction(adminB.request, "/settings", fields, baseURL!);
  expect(await deniedCount(uid, "action:saveJobType")).toBe(before + 1);
  await adminB.context().close();
  const after = await one<{ name: string }>(`SELECT name FROM "JobType" WHERE id = $1`, [
    target.id,
  ]);
  expect(after.name).toBe(target.name);
});
