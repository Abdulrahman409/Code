import { randomUUID } from "node:crypto";
import type { Browser } from "@playwright/test";
import { email, expect, freshIp, one, pool, signIn, test, type RoleKey } from "../support/e2e";
import { PDF, PNG } from "../support/files";

/**
 * Phase 6 step 3: AI suggestions on screen. An agent sends a deed and a lease
 * through the intake route; their readings are stored as the reader would
 * store them (no API call in tests). The reviewer sees the deed values beside
 * the asset's values, low confidence highlighted, and copies one into the
 * form; the agent copies the lease values into a new lease. Roles without
 * access and other organizations see nothing.
 *
 * Uses its own warehouse, E2E-AIR-WHS, removed afterwards.
 */

test.describe.configure({ mode: "serial" });

const CODE = "E2E-AIR-WHS";
const TENANT = "مؤسسة الاختبار التجارية";
let id = "";
let unitId = "";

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

async function cleanup() {
  await pool.query(
    `DELETE FROM "Payment" WHERE "leaseId" IN (SELECT l.id FROM "Lease" l JOIN "Unit" u ON u.id = l."unitId" JOIN "Asset" a ON a.id = u."assetId" WHERE a.code = $1)`,
    [CODE],
  );
  await pool.query(
    `DELETE FROM "Lease" WHERE "unitId" IN (SELECT u.id FROM "Unit" u JOIN "Asset" a ON a.id = u."assetId" WHERE a.code = $1)`,
    [CODE],
  );
  await pool.query(
    `DELETE FROM "AiFieldMark" WHERE "submissionId" IN (SELECT s.id FROM "Submission" s JOIN "Asset" a ON a.id = s."assetId" WHERE a.code = $1)`,
    [CODE],
  );
  for (const table of ["Attachment", "Submission", "Unit", "WarehouseDetails"]) {
    await pool.query(
      `DELETE FROM "${table}" WHERE "assetId" IN (SELECT id FROM "Asset" WHERE code = $1)`,
      [CODE],
    );
  }
  await pool.query(`DELETE FROM "Asset" WHERE code = $1`, [CODE]);
}

test.beforeAll(async () => {
  await cleanup();
  const base = await one<{
    organizationId: string;
    ownerId: string;
    agentId: string;
    reviewerId: string;
  }>(
    `SELECT a."organizationId", a."ownerId",
       (SELECT "agentId" FROM "user" WHERE email = $1) AS "agentId",
       (SELECT id FROM "user" WHERE email = $2) AS "reviewerId"
     FROM "Asset" a WHERE a.code = 'A-LND-001'`,
    [email("agent"), email("reviewer")],
  );
  id = randomUUID();
  unitId = randomUUID();
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "deedNumber", district, "areaSqm",
       "agentId", "reviewerId", "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'WAREHOUSE', 'OLD-1', 'السلي', 2500, $5, $6, 'DRAFT', now())`,
    [id, base.organizationId, base.ownerId, CODE, base.agentId, base.reviewerId],
  );
  await pool.query(`INSERT INTO "WarehouseDetails" ("assetId", "organizationId") VALUES ($1, $2)`, [
    id,
    base.organizationId,
  ]);
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $2, $3, 'W1', 'SUB_WAREHOUSE', 'VACANT', now())`,
    [unitId, base.organizationId, id],
  );
});

test.afterAll(cleanup);

test("the agent's deed and lease are read into suggestions", async ({ page }) => {
  await signIn(page, email("agent"));
  const res = await page.request.post("/api/intake", {
    multipart: {
      entry: JSON.stringify({
        clientRequestId: randomUUID(),
        assetId: id,
        newAsset: null,
        values: {},
      }),
      kind: "DEED",
      file: { name: "صك.pdf", mimeType: "application/pdf", buffer: PDF },
    },
  });
  expect(res.status()).toBe(201);
  const { submissionId } = await res.json();
  const res2 = await page.request.post("/api/intake", {
    multipart: {
      entry: JSON.stringify({
        clientRequestId: randomUUID(),
        assetId: id,
        newAsset: null,
        values: {},
      }),
      kind: "LEASE",
      file: { name: "عقد.png", mimeType: "image/png", buffer: PNG },
    },
  });
  expect(res2.status()).toBe(201);
  const lease = (await res2.json()).submissionId;

  const file = async (sid: string) =>
    (await one<{ id: string }>(`SELECT id FROM "Attachment" WHERE "submissionId" = $1`, [sid])).id;
  const deedReading = {
    threshold: 0.8,
    readings: [
      {
        attachmentId: await file(submissionId),
        kind: "DEED",
        models: ["claude-haiku-5-5", "claude-sonnet-5-5"],
        fields: {
          deedNumber: { value: "410112345678", confidence: 0.62 },
          district: { value: "السلي", confidence: 0.97 },
          areaSqm: { value: "2510.5", confidence: 0.9 },
        },
        lowConfidence: ["deedNumber"],
      },
    ],
  };
  const leaseReading = {
    threshold: 0.8,
    readings: [
      {
        attachmentId: await file(lease),
        kind: "LEASE",
        models: ["claude-haiku-5-5"],
        fields: {
          tenantName: { value: TENANT, confidence: 0.92 },
          startDate: { value: "2027-01-01", confidence: 0.9 },
          endDate: { value: "2027-12-31", confidence: 0.9 },
          annualRent: { value: "48000", confidence: 0.88 },
          paymentFrequency: { value: "QUARTERLY", confidence: 0.85 },
          ejarContractNumber: { value: null, confidence: 0 },
        },
        lowConfidence: [],
      },
    ],
  };
  await pool.query(`UPDATE "Submission" SET "suggestedValues" = $2 WHERE id = $1`, [
    submissionId,
    JSON.stringify(deedReading),
  ]);
  await pool.query(`UPDATE "Submission" SET "suggestedValues" = $2 WHERE id = $1`, [
    lease,
    JSON.stringify(leaseReading),
  ]);
});

test("the reviewer sees each value read beside the asset's, low confidence highlighted", async ({
  page,
}) => {
  await signIn(page, email("reviewer"));
  await page.goto(`/review/${id}`);
  const marks = page.getByTestId("ai-marks");
  await expect(marks).toBeVisible();
  const deed = marks.locator('[data-kind="DEED"][data-field="deedNumber"]');
  await expect(deed).toHaveAttribute("data-low", "true");
  await expect(deed).toContainText("OLD-1");
  await expect(deed.getByTestId("ai-value")).toHaveText("410112345678");
  await expect(deed).toContainText("62%");
  await expect(marks.locator('[data-field="district"]')).toHaveAttribute("data-low", "false");
  // Lease values are marked here too; the Ejar number was not read, so it is not listed.
  await expect(marks.locator('[data-kind="LEASE"][data-field="tenantName"]')).toContainText(TENANT);
  await expect(marks.locator('[data-field="ejarContractNumber"]')).toHaveCount(0);
  await expect(marks.getByTestId("ai-mark")).toHaveCount(8);
});

test("the reviewer copies a value into the form and saves it", async ({ page }) => {
  await signIn(page, email("reviewer"));
  await page.goto(`/assets/${id}/edit`);
  await page.locator('[data-field="deedNumber"]').getByTestId("ai-use").click();
  await expect(page.locator('[data-testid="asset-form"] [name="deedNumber"]')).toHaveValue(
    "410112345678",
  );
  await page.locator('[data-testid="asset-form"] button[type="submit"]').click();
  await page.waitForURL(`**/assets/${id}`);
  const asset = await one<{ deedNumber: string; areaSqm: string }>(
    `SELECT "deedNumber", "areaSqm" FROM "Asset" WHERE id = $1`,
    [id],
  );
  // Only the value the reviewer chose was taken.
  expect(asset).toEqual({ deedNumber: "410112345678", areaSqm: "2500.00" });
});

test("the agent copies lease values into a new lease", async ({ page }) => {
  await signIn(page, email("agent"));
  await page.goto(`/assets/${id}/units/${unitId}/leases/new`);
  const panel = page.getByTestId("ai-suggestions");
  await expect(panel.locator('[data-field="tenantName"]')).toContainText(TENANT);
  await expect(panel.locator('[data-field="paymentFrequency"]')).toContainText("ربع سنوي");
  for (const f of ["tenantName", "startDate", "endDate", "annualRent", "paymentFrequency"]) {
    await panel.locator(`[data-field="${f}"]`).getByTestId("ai-use").click();
  }
  await page.getByTestId("lease-save").click();
  await page.waitForURL((url) => !url.pathname.endsWith("/new"));
  const lease = await one<{ tenantName: string; annualRent: string; paymentFrequency: string }>(
    `SELECT "tenantName", "annualRent", "paymentFrequency" FROM "Lease" WHERE "unitId" = $1`,
    [unitId],
  );
  expect(lease).toEqual({
    tenantName: TENANT,
    annualRent: "48000.00",
    paymentFrequency: "QUARTERLY",
  });

  // A new lease puts the asset back to draft (Phase 5 rule); the agent sends it again.
  await page.goto(`/assets/${id}`);
  await page.getByTestId("send-for-review").click();
  await expect(page.getByTestId("review-status")).toHaveText("بانتظار المراجعة");
});

test("approval waits until every value is marked, then the marks are counted", async ({ page }) => {
  await signIn(page, email("reviewer"));
  await page.goto(`/review/${id}`);
  const rows = page.getByTestId("ai-mark");
  // Mark all but the tenant's name.
  const count = await rows.count();
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    if ((await row.getAttribute("data-field")) === "tenantName") continue;
    const wrong = (await row.getAttribute("data-field")) === "areaSqm";
    await row.getByTestId(wrong ? "mark-wrong" : "mark-correct").check();
  }
  await page.getByTestId("approve").click();
  await expect(page.getByRole("alert").first()).toContainText("قبل الاعتماد");
  // The marks already given are kept; the missing one is added.
  await expect(page.locator('[data-field="areaSqm"]').getByTestId("mark-wrong")).toBeChecked();
  await page.locator('[data-field="tenantName"]').getByTestId("mark-correct").check();
  await page.getByTestId("approve").click();
  await page.waitForURL("**/review");

  const status = await one<{ reviewStatus: string }>(
    `SELECT "reviewStatus" FROM "Asset" WHERE id = $1`,
    [id],
  );
  expect(status.reviewStatus).toBe("APPROVED");
  const marks = await one<{ n: string; correct: string }>(
    `SELECT count(*) AS n, count(*) FILTER (WHERE m.correct) AS correct
     FROM "AiFieldMark" m JOIN "Submission" s ON s.id = m."submissionId" WHERE s."assetId" = $1`,
    [id],
  );
  expect(marks).toEqual({ n: "8", correct: "7" });
});

test("the manager sees the accuracy; other roles and organizations do not", async ({
  browser,
  baseURL,
}) => {
  const manager = await as(browser, baseURL!, "manager");
  await manager.goto("/owners");
  await manager.getByTestId("ai-accuracy-link").click();
  await expect(manager.getByTestId("page-ai-reading")).toBeVisible();
  // Two entries: the deed (2 of 3 correct) and the lease (5 of 5); 7 of 8 in all.
  const rows = manager.locator('[data-testid="entry-row"]', { hasText: CODE });
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("100%");
  await expect(rows.nth(1)).toContainText("67%");
  await expect(manager.getByTestId("total").getByTestId("share")).toHaveText("88%");
  await expect(manager.getByTestId("deeds").getByTestId("share")).toHaveText("67%");
  await expect(manager.locator("body")).not.toContainText(TENANT);
  await manager.context().close();

  for (const role of ["agent", "reviewer", "owner", "finance", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    await page.goto("/ai-reading");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    await page.context().close();
  }
  const other = await as(browser, baseURL!, "manager", "b");
  await other.goto("/ai-reading");
  await expect(other.locator('[data-testid="entry-row"]', { hasText: CODE })).toHaveCount(0);
  await other.context().close();
});

test("roles without access and other organizations see no suggestions", async ({
  browser,
  baseURL,
}) => {
  const finance = await as(browser, baseURL!, "finance");
  await finance.goto(`/assets/${id}/units/${unitId}/leases/new`);
  await expect(finance.getByTestId("access-denied")).toBeVisible();
  await expect(finance.getByTestId("ai-suggestions")).toHaveCount(0);
  await finance.context().close();

  for (const role of ["manager", "reviewer", "agent"] as const) {
    const other = await as(browser, baseURL!, role, "b");
    for (const path of [
      `/review/${id}`,
      `/assets/${id}/edit`,
      `/assets/${id}/units/${unitId}/leases/new`,
    ]) {
      await other.goto(path);
      await expect(other.getByTestId("ai-suggestions")).toHaveCount(0);
      await expect(other.locator("body")).not.toContainText(TENANT);
    }
    await other.context().close();
  }
});
