import type { Browser, Page } from "@playwright/test";
import { PDF } from "../support/files";
import { email, expect, freshIp, one, pool, signIn, test, type RoleKey } from "../support/e2e";

/**
 * Compliance screens (after-pilot item 5, step 2):
 * - The portfolio manager adds a document type required for land; the
 *   approved land property shows as missing on the compliance page.
 * - The agent records the document; with the expiry inside the alert days it
 *   is due soon. The dates and the file are checked.
 * - "Renewal applied for" shows its date and note; a renewal clears the alert
 *   and keeps the old record as history.
 * - The dashboard links to the list while anything is missing.
 * - The owner sees the counts and the list but no forms.
 *
 * All test data is invented.
 */

const TYPE = "e2e-cmp-تصريح اختبار";
const ASSET = "A-LND-001";

test.describe.configure({ mode: "serial" });

async function pageFor(browser: Browser, baseURL: string | undefined, role: RoleKey) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role));
  return page;
}

/** A Riyadh calendar date some days from today, as YYYY-MM-DD. */
function day(offset: number) {
  const now = new Date(Date.now() + 3 * 3600_000 + offset * 86400_000);
  return now.toISOString().slice(0, 10);
}

async function cleanUp() {
  const types = `SELECT id FROM "DocumentType" WHERE name LIKE 'e2e-cmp-%'`;
  const docs = `SELECT id FROM "ComplianceDocument" WHERE "documentTypeId" IN (${types})`;
  await pool.query(`DELETE FROM "Attachment" WHERE "complianceDocumentId" IN (${docs})`);
  await pool.query(`UPDATE "ComplianceDocument" SET "replacedById" = NULL WHERE id IN (${docs})`);
  await pool.query(`DELETE FROM "ComplianceDocument" WHERE id IN (${docs})`);
  await pool.query(`DELETE FROM "DocumentType" WHERE name LIKE 'e2e-cmp-%'`);
}

// The review spec moves this property through review; approve it for this
// run and put the old status back afterwards.
let oldStatus = "APPROVED";
test.beforeAll(async () => {
  await cleanUp();
  const row = await one<{ reviewStatus: string }>(
    `SELECT "reviewStatus" FROM "Asset" WHERE code = $1`,
    [ASSET],
  );
  oldStatus = row.reviewStatus;
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE code = $1`, [ASSET]);
});
test.afterAll(async () => {
  await cleanUp();
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = $2::"ReviewStatus" WHERE code = $1`, [
    ASSET,
    oldStatus,
  ]);
});

const alertRow = (page: Page) =>
  page.locator(`[data-testid="alert-row"][data-asset="${ASSET}"][data-type="${TYPE}"]`);
const sectionRow = (page: Page) =>
  page.locator(`[data-testid="compliance-row"][data-type="${TYPE}"]`);

async function openAsset(page: Page) {
  const { id } = await one<{ id: string }>(`SELECT id FROM "Asset" WHERE code = $1`, [ASSET]);
  await page.goto(`/assets/${id}`);
  await expect(page.getByTestId("compliance-section")).toBeVisible();
}

test("the manager adds a type and the land property shows as missing", async ({
  browser,
  baseURL,
}) => {
  const page = await pageFor(browser, baseURL, "manager");
  await page.goto("/compliance");
  await expect(page.getByTestId("page-compliance")).toBeVisible();
  const setup = page.getByTestId("compliance-setup");
  await setup.getByTestId("doc-type-new").click();
  const form = setup.getByTestId("doc-type-form");
  await form.locator('input[name="name"]').fill(TYPE);
  await form.getByTestId("doc-type-level-PROPERTY").check();
  await form.locator('input[name="leadDays"]').fill("30");
  await form.getByTestId("doc-type-asset_LAND").check();
  await form.getByTestId("doc-type-save").click();
  await expect(setup.locator(`[data-testid="doc-type-row"][data-name="${TYPE}"]`)).toBeVisible();

  await page.reload();
  await expect(alertRow(page)).toHaveAttribute("data-kind", "MISSING");
  const missing = Number(await page.getByTestId("count-missing").innerText());
  expect(missing).toBeGreaterThan(0);

  await page.goto("/dashboard");
  await expect(page.getByTestId("compliance-count")).toBeVisible();
  await page.context().close();
});

test("the agent records the document; dates and file are checked", async ({ browser, baseURL }) => {
  const page = await pageFor(browser, baseURL, "agent");
  await openAsset(page);
  const row = sectionRow(page);
  await expect(row).toHaveAttribute("data-state", "MISSING");
  await row.getByTestId("doc-record").click();
  const form = page.getByTestId("doc-form");

  // No file, and an expiry before the issue date.
  await form.locator('input[name="issueDate"]').fill(day(0));
  await form.locator('input[name="expiryDate"]').fill(day(-5));
  await form.getByTestId("doc-save").click();
  await expect(form.getByTestId("doc-error-expiryDate")).toBeVisible();
  await expect(form.getByTestId("doc-error-file")).toBeVisible();

  await form.locator('input[name="number"]').fill("CMP-0001");
  await form.locator('input[name="expiryDate"]').fill(day(10));
  await form.getByTestId("doc-file").setInputFiles({
    name: "permit.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await form.getByTestId("doc-save").click();
  await expect(form).toBeHidden();
  await expect(row).toHaveAttribute("data-state", "DUE_SOON");
  await expect(row.getByTestId("doc-file")).toHaveCount(1);
  const href = await row.getByTestId("doc-file").getAttribute("href");
  const file = await page.request.get(href!);
  expect(file.status()).toBe(200);

  // Renewal applied for, with a note.
  await row.getByTestId("doc-applied").click();
  await page.getByTestId("applied-note").fill("قدم الطلب عبر بلدي");
  await page.getByTestId("applied-save").click();
  await expect(row.getByTestId("doc-applied-note")).toContainText("قدم الطلب عبر بلدي");

  await page.goto("/compliance");
  await expect(alertRow(page)).toHaveAttribute("data-kind", "DUE_SOON");
  await expect(alertRow(page).getByTestId("alert-applied")).toBeVisible();
  await page.context().close();
});

test("a renewal clears the alert and keeps the old record", async ({ browser, baseURL }) => {
  const page = await pageFor(browser, baseURL, "agent");
  await openAsset(page);
  const row = sectionRow(page);
  await row.getByTestId("doc-renew").click();
  const form = page.getByTestId("renew-form");
  await form.locator('input[name="expiryDate"]').fill(day(400));
  await form.getByTestId("renew-file").setInputFiles({
    name: "permit-2.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await form.getByTestId("renew-save").click();
  await expect(form).toBeHidden();
  await expect(row).toHaveAttribute("data-state", "VALID");
  await expect(row.getByTestId("doc-history-row")).toHaveCount(1);

  await page.goto("/compliance");
  await expect(page.getByTestId("page-compliance")).toBeVisible();
  await expect(alertRow(page)).toHaveCount(0);
  await page.context().close();
});

test("the owner sees the list but no forms", async ({ browser, baseURL }) => {
  const page = await pageFor(browser, baseURL, "owner");
  await page.goto("/compliance");
  await expect(page.getByTestId("page-compliance")).toBeVisible();
  await expect(page.getByTestId("compliance-setup")).toHaveCount(0);
  await openAsset(page);
  await expect(sectionRow(page)).toHaveAttribute("data-state", "VALID");
  await expect(page.getByTestId("doc-renew")).toHaveCount(0);
  await expect(page.getByTestId("doc-add")).toHaveCount(0);
  await page.context().close();
});
