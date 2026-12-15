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

test("the reviewer sees deed values beside the asset's, low confidence highlighted", async ({
  page,
}) => {
  await signIn(page, email("reviewer"));
  await page.goto(`/review/${id}`);
  const panel = page.getByTestId("ai-suggestions");
  await expect(panel).toBeVisible();
  const deed = panel.locator('[data-field="deedNumber"]');
  await expect(deed).toHaveAttribute("data-low", "true");
  await expect(deed).toContainText("OLD-1");
  await expect(deed.getByTestId("ai-value")).toHaveText("410112345678");
  await expect(deed).toContainText("62%");
  await expect(panel.locator('[data-field="district"]')).toHaveAttribute("data-low", "false");
  // Lease readings belong on the lease form, not here.
  await expect(panel.locator('[data-field="tenantName"]')).toHaveCount(0);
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
