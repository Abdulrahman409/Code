import { PDF } from "../support/files";
import { assetId, email, expect, freshIp, one, pool, signIn, test } from "../support/e2e";

/**
 * Arrears case files (after-pilot item 3). A test lease sits on a new unit
 * of the approved building A-BLD-001 (agent A is assigned to it), with one
 * 12,000 instalment due 1 January 2020 and nothing collected, so it is far
 * past the 30 days the seed sets. Names are invented.
 */

const TENANT = "مستأجر متأخر للاختبار";
const UNIT = "CASE-E2E-1";
let leaseId = "";

async function addLateLease() {
  const asset = await assetId("A-BLD-001");
  const { organizationId } = await one<{ organizationId: string }>(
    `SELECT "organizationId" FROM "Asset" WHERE id = $1`,
    [asset],
  );
  const suffix = `case_${Date.now()}`;
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $2, $3, $4, 'SHOP', 'VACANT', now())`,
    [`u_${suffix}`, organizationId, asset, UNIT],
  );
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate",
       "annualRent", "paymentFrequency", "updatedAt")
     VALUES ($1, $2, $3, $4, '2020-01-01', '2099-12-31', 12000, 'ANNUAL', now())`,
    [`l_${suffix}`, organizationId, `u_${suffix}`, TENANT],
  );
  await pool.query(
    `INSERT INTO "Payment" (id, "organizationId", "leaseId", "dueDate", "amountDue", "updatedAt")
     VALUES ($1, $2, $3, '2020-01-01', 12000, now())`,
    [`p_${suffix}`, organizationId, `l_${suffix}`],
  );
  return `l_${suffix}`;
}

async function removeLateLease() {
  const rows = await pool.query(
    `SELECT l.id, l."unitId" FROM "Lease" l JOIN "Unit" u ON u.id = l."unitId" WHERE u.code = $1`,
    [UNIT],
  );
  for (const r of rows.rows as { id: string; unitId: string }[]) {
    await pool.query(
      `DELETE FROM "Attachment" WHERE "caseContactId" IN
         (SELECT c.id FROM "CaseContact" c JOIN "ArrearsCase" a ON a.id = c."caseId" WHERE a."leaseId" = $1)`,
      [r.id],
    );
    await pool.query(
      `DELETE FROM "CaseContact" WHERE "caseId" IN (SELECT id FROM "ArrearsCase" WHERE "leaseId" = $1)`,
      [r.id],
    );
    await pool.query(`DELETE FROM "ArrearsCase" WHERE "leaseId" = $1`, [r.id]);
    await pool.query(`DELETE FROM "Payment" WHERE "leaseId" = $1`, [r.id]);
    await pool.query(`DELETE FROM "Lease" WHERE id = $1`, [r.id]);
    await pool.query(`DELETE FROM "Unit" WHERE id = $1`, [r.unitId]);
  }
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  // Earlier specs can leave the building waiting for review; cases need it approved.
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE code = 'A-BLD-001'`);
  await pool.query(
    `UPDATE "Setting" SET value = '30' WHERE key = 'ARREARS_CASE_DAYS'
       AND "organizationId" = (SELECT "organizationId" FROM "Asset" WHERE code = 'A-BLD-001')`,
  );
  await removeLateLease();
  leaseId = await addLateLease();
});
test.afterAll(removeLateLease);

test("a late lease shows as an automatic case, not yet saved", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto("/cases");
  const row = page.getByTestId("case-row").filter({ hasText: TENANT });
  await expect(row).toHaveAttribute("data-saved", "0");
  await expect(row.getByTestId("case-stage")).toHaveAttribute("data-stage", "OPEN");
  const saved = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "ArrearsCase" WHERE "leaseId" = $1`,
    [leaseId],
  );
  expect(saved.n).toBe(0);

  await page.goto("/leases");
  await page
    .getByTestId("arrears-row")
    .filter({ hasText: TENANT })
    .getByTestId("arrears-case")
    .click();
  await expect(page.getByTestId("page-case")).toBeVisible();
  await expect(page.getByTestId("case-pending")).toBeVisible();
  // Opened on the day the threshold was passed: 1 January 2020 plus 30 days.
  await expect(page.getByTestId("current-opened")).toContainText("2020-01-31");
});

test("the agent records a call, which saves the case and moves its step", async ({ page }) => {
  await signIn(page, email("agent"));
  await page.goto(`/cases/${leaseId}`);
  const form = page.getByTestId("contact-form");
  await form.locator('select[name="type"]').selectOption("CALL");
  await form.locator('textarea[name="note"]').fill("وعد بالسداد نهاية الشهر");
  await form.locator('input[name="nextStep"]').fill("متابعة السداد");
  await form.locator('input[name="nextStepDue"]').fill("2099-01-01");
  await form.locator('select[name="stage"]').selectOption("PROMISE");
  await page.getByTestId("contact-submit").click();
  await expect(page.getByTestId("contact-item")).toHaveCount(1);
  await expect(page.getByTestId("current-stage")).toHaveAttribute("data-stage", "PROMISE");
  await expect(page.getByTestId("current-next-step")).toContainText("متابعة السداد");

  const saved = await one<{ automatic: boolean; opened: string; stage: string }>(
    `SELECT "openedAutomatically" AS automatic, to_char("openedOn", 'YYYY-MM-DD') AS opened, stage
       FROM "ArrearsCase" WHERE "leaseId" = $1`,
    [leaseId],
  );
  expect(saved).toEqual({ automatic: true, opened: "2020-01-31", stage: "PROMISE" });
});

test("a formal notice needs its file, and the file is kept with the contact", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto(`/cases/${leaseId}`);
  const form = page.getByTestId("contact-form");
  await form.locator('select[name="type"]').selectOption("NOTICE");
  await form.locator('textarea[name="note"]').fill("سُلّم الإنذار");
  await form.locator('select[name="stage"]').selectOption("NOTICE");
  await page.getByTestId("contact-submit").click();
  await expect(page.getByTestId("contact-error-notice")).toBeVisible();

  await form.locator('input[name="notice"]').setInputFiles({
    name: "notice.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await page.getByTestId("contact-submit").click();
  await expect(page.getByTestId("contact-item")).toHaveCount(2);
  await expect(page.getByTestId("notice-file")).toHaveCount(1);
  const href = await page.getByTestId("notice-file").getAttribute("href");
  const res = await page.request.get(href!);
  expect(res.status()).toBe(200);
});

test("the agent cannot close; the manager closes with a reason", async ({
  page,
  browser,
  baseURL,
}) => {
  await signIn(page, email("agent"));
  await page.goto(`/cases/${leaseId}`);
  await expect(page.getByTestId("case-close-start")).toHaveCount(0);
  const denied = await page.request.post(`/api/leases/${leaseId}/case/close`, {
    multipart: { reason: "PAID" },
  });
  expect(denied.status()).toBe(403);

  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const manager = await context.newPage();
  await signIn(manager, email("manager"));
  await manager.goto(`/cases/${leaseId}`);
  await manager.getByTestId("case-close-start").click();
  await manager.getByTestId("close-submit").click();
  await expect(manager.getByTestId("close-error-reason")).toBeVisible();
  await manager.locator('select[name="reason"]').selectOption("INSTALMENTS");
  await manager.getByTestId("close-submit").click();
  await expect(manager.getByTestId("no-case")).toBeVisible();
  await expect(manager.getByTestId("earlier-case")).toHaveCount(1);

  // The arrears it covered do not open a new automatic case.
  await manager.goto("/cases");
  await expect(manager.getByTestId("case-row").filter({ hasText: TENANT })).toHaveCount(0);
  await expect(manager.getByTestId("closed-case-row").filter({ hasText: TENANT })).toHaveCount(1);
  await context.close();
});

test("a closed lease can be opened again by hand", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto(`/cases/${leaseId}`);
  await page.getByTestId("case-open").click();
  await expect(page.getByTestId("current-opened")).toHaveAttribute("data-automatic", "0");
  const open = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "ArrearsCase" WHERE "leaseId" = $1 AND "closedAt" IS NULL`,
    [leaseId],
  );
  expect(open.n).toBe(1);
});
