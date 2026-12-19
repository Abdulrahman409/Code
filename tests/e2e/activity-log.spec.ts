import type { Browser, Locator } from "@playwright/test";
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

/**
 * Design gaps D17: the activity log at the bottom of the asset, lease,
 * maintenance request and case pages, and in each compliance document's row.
 * Done when a real change shows up in the right log as
 * "[date time] · Name (Role) · what · action" with "from … to …" per field,
 * personal fields stay hidden, anyone who can open the record sees its log,
 * and the wrong role or another company sees neither the record nor its log.
 *
 * Test data, all invented, on A-BLD-001 (owner A; agent A assigned): one
 * unit with a lease overdue since 2020 (so an arrears case opens by itself),
 * one accepted maintenance request and one expired civil defence certificate.
 */

const P = "e2e-act";
const UNIT = `${P}-unit`;
const LEASE = `${P}-lease`;
const REQUEST = `${P}-mnt`;
const DOC = `${P}-doc`;
const NOTE = "ملاحظة سرية لاختبار السجل";
const REASON = "سبب إلغاء سري لاختبار السجل";

let asset = "";
let org = "";
const leasePath = () => `/assets/${asset}/units/${UNIT}/leases/${LEASE}`;

async function cleanUp() {
  const cases = `SELECT id FROM "ArrearsCase" WHERE "leaseId" = '${LEASE}'`;
  await pool.query(
    `DELETE FROM "Attachment" WHERE "caseContactId" IN (SELECT id FROM "CaseContact" WHERE "caseId" IN (${cases}))`,
  );
  await pool.query(`DELETE FROM "CaseContact" WHERE "caseId" IN (${cases})`);
  await pool.query(`DELETE FROM "ArrearsCase" WHERE "leaseId" = $1`, [LEASE]);
  await pool.query(`DELETE FROM "Payment" WHERE "leaseId" = $1`, [LEASE]);
  await pool.query(`DELETE FROM "Lease" WHERE id = $1`, [LEASE]);
  await pool.query(`DELETE FROM "Unit" WHERE id = $1`, [UNIT]);
  await pool.query(`DELETE FROM "MaintenanceRequest" WHERE id = $1`, [REQUEST]);
  await pool.query(`DELETE FROM "ComplianceDocument" WHERE id = $1`, [DOC]);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; asset: string; job: string; type: string }>(
    `SELECT a."organizationId" AS org, a.id AS asset, j.id AS job, t.id AS type
       FROM "Asset" a
       JOIN "JobType" j ON j."organizationId" = a."organizationId" AND j.name = 'سباكة'
       JOIN "DocumentType" t ON t."organizationId" = a."organizationId"
        AND t.name = 'شهادة سلامة الدفاع المدني'
      WHERE a.code = 'A-BLD-001'`,
  );
  asset = ref.asset;
  org = ref.org;
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE id = $1`, [asset]);
  await pool.query(
    `UPDATE "Setting" SET value = '30' WHERE key = 'ARREARS_CASE_DAYS' AND "organizationId" = $1`,
    [org],
  );
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $2, $3, 'E2E-ACT', 'SHOP', 'VACANT', now())`,
    [UNIT, org, asset],
  );
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate",
       "annualRent", "paymentFrequency", "updatedAt")
     VALUES ($1, $2, $3, 'مستأجر اختبار السجل', '2020-01-01', '2099-12-31', 12000, 'ANNUAL', now())`,
    [LEASE, org, UNIT],
  );
  await pool.query(
    `INSERT INTO "Payment" (id, "organizationId", "leaseId", "dueDate", "amountDue", "updatedAt")
     VALUES ($1, $2, $3, '2020-01-01', 12000, now())`,
    [`${P}-pay`, org, LEASE],
  );
  await pool.query(
    `INSERT INTO "MaintenanceRequest" (id, "organizationId", "assetId", "jobTypeId", source, status,
       description, "acceptedAt", "updatedAt")
     VALUES ($1, $2, $3, $4, 'STAFF', 'ACCEPTED', 'طلب لاختبار السجل', now(), now())`,
    [REQUEST, org, asset, ref.job],
  );
  await pool.query(
    `INSERT INTO "ComplianceDocument" (id, "organizationId", "assetId", "documentTypeId", number,
       "expiryDate", "updatedAt")
     VALUES ($1, $2, $3, $4, 'E2E-ACT-1', current_date - 5, now())`,
    [DOC, org, asset, ref.type],
  );
});
test.afterAll(cleanUp);

async function pageFor(
  browser: Browser,
  baseURL: string | undefined,
  role: RoleKey,
  orgKey: "a" | "b" = "a",
) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, orgKey));
  return page;
}

/** Opens a log and returns its entries about one kind of record. */
async function entriesIn(log: Locator, entity: string) {
  await log.locator("summary").click();
  return log.locator(`[data-testid="activity-entry"][data-entity="${entity}"]`);
}

test("a collection shows in the lease log and the asset log, with who, role and amounts", async ({
  browser,
  baseURL,
}) => {
  const agent = await pageFor(browser, baseURL, "agent");
  await agent.goto(leasePath());
  const form = agent
    .locator('[data-testid="payment-row"][data-due="2020-01-01"]')
    .getByTestId("collection-form");
  await form.locator('[name="amount"]').fill("5000");
  await form.locator('[name="collectionDate"]').fill("2020-01-05");
  await form.getByTestId("collection-save").click();
  await expect(agent.getByTestId("lease-collected")).toHaveText("5,000.00 ر.س");
  await agent.reload();

  const log = agent.getByTestId("activity-log");
  await expect(log).not.toHaveAttribute("open");
  const payments = await entriesIn(log, "Payment");
  await expect(payments).toHaveCount(1);
  const entry = payments.first();
  await expect(entry.getByTestId("activity-stamp")).toHaveText(
    /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\]$/,
  );
  const agentName = (
    await one<{ name: string }>(`SELECT name FROM "user" WHERE email = $1`, [email("agent")])
  ).name;
  await expect(entry.getByTestId("activity-user")).toHaveText(`${agentName} (الوكيل)`);
  await expect(entry).toContainText("تعديل");
  const amount = entry.locator('[data-testid="activity-field"][data-field="amountCollected"]');
  await expect(amount).toContainText("من");
  await expect(amount.getByTestId("before")).toHaveText("0.00 ر.س");
  await expect(amount.getByTestId("after")).toHaveText("5,000.00 ر.س");
  await expect(
    entry.locator(
      '[data-testid="activity-field"][data-field="collectionDate"] [data-testid="after"]',
    ),
  ).toHaveText("2020-01-05");
  // The lease log holds only this lease's records.
  await expect(log.getByTestId("activity-entry")).toHaveCount(
    await log.locator('[data-testid="activity-entry"][data-entity="Payment"]').count(),
  );

  await agent.goto(`/assets/${asset}`);
  const assetLog = agent.getByTestId("activity-log");
  await expect(await entriesIn(assetLog, "Payment")).not.toHaveCount(0);
  await expect(assetLog.getByTestId("activity-more")).toHaveAttribute(
    "href",
    `/assets/${asset}/history`,
  );
  await agent.context().close();
});

test("a case contact and the step it moved to show in the case log, without the note", async ({
  browser,
  baseURL,
}) => {
  const agent = await pageFor(browser, baseURL, "agent");
  const res = await agent.request.post(`/api/leases/${LEASE}/case/contacts`, {
    multipart: { type: "CALL", date: "2026-12-01", note: NOTE, stage: "CONTACTED" },
  });
  expect(res.status()).toBe(201);
  await agent.goto(`/cases/${LEASE}`);
  const log = agent.getByTestId("activity-log");
  const contacts = await entriesIn(log, "CaseContact");
  await expect(contacts).toHaveCount(1);
  await expect(contacts.first()).toHaveAttribute("data-action", "CREATE");
  const stage = log.locator(
    '[data-testid="activity-entry"][data-entity="ArrearsCase"] [data-testid="activity-field"][data-field="stage"]',
  );
  await expect(stage.getByTestId("before")).toHaveText("مفتوح");
  await expect(stage.getByTestId("after")).toHaveText("تم التواصل");
  await expect(log).not.toContainText(NOTE);
  await agent.context().close();
});

test("cancelling a request shows the step change and hides the reason", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  const res = await manager.request.post(`/api/maintenance/${REQUEST}/cancel`, {
    multipart: { reason: REASON },
  });
  expect(res.status()).toBe(200);
  await manager.goto(`/maintenance/${REQUEST}`);
  const log = manager.getByTestId("activity-log");
  const entries = await entriesIn(log, "MaintenanceRequest");
  await expect(entries).toHaveCount(1);
  const status = entries.first().locator('[data-testid="activity-field"][data-field="status"]');
  await expect(status.getByTestId("before")).toHaveText("مقبول");
  await expect(status.getByTestId("after")).toHaveText("ملغى");
  await expect(entries.first()).toContainText("(مدير المحفظة)");
  await expect(
    entries
      .first()
      .locator('[data-testid="activity-field"][data-field="cancelReason"] [data-testid="after"]'),
  ).toHaveText("(مخفي، تغيّر)");
  await expect(log).not.toContainText(REASON);
  await manager.context().close();
});

test("marking a renewal applied shows in that document's row", async ({ browser, baseURL }) => {
  const agent = await pageFor(browser, baseURL, "agent");
  const res = await agent.request.post(`/api/compliance/${DOC}/applied`, {
    multipart: { appliedAt: "2026-12-10", renewalNote: "قُدّم الطلب" },
  });
  expect(res.status()).toBe(200);
  await agent.goto(`/assets/${asset}`);
  const row = agent.locator(
    '[data-testid="compliance-row"][data-type="شهادة سلامة الدفاع المدني"]',
  );
  const log = row.getByTestId("doc-activity");
  const entries = await entriesIn(log, "ComplianceDocument");
  await expect(entries).toHaveCount(1);
  await expect(
    entries
      .first()
      .locator(
        '[data-testid="activity-field"][data-field="renewalAppliedAt"] [data-testid="after"]',
      ),
  ).toHaveText("2026-12-10");
  await agent.context().close();
});

test("the owner and finance read every log on records they can open", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["owner", "finance"] as const) {
    const page = await pageFor(browser, baseURL, role);
    for (const path of [
      leasePath(),
      `/cases/${LEASE}`,
      `/maintenance/${REQUEST}`,
      `/assets/${asset}`,
    ]) {
      await page.goto(path);
      await expect(page.getByTestId("activity-log"), `${role} ${path}`).toBeVisible();
      expect(
        Number(await page.getByTestId("activity-log").getAttribute("data-count")),
      ).toBeGreaterThan(0);
    }
    await expect(page.getByTestId("doc-activity").first()).toBeVisible();
    await page.context().close();
  }
});

test("the wrong role sees neither the record nor its log, and it is logged", async ({
  browser,
  baseURL,
}) => {
  const reviewer = await pageFor(browser, baseURL, "reviewer");
  for (const path of [`/cases/${LEASE}`, `/maintenance/${REQUEST}`]) {
    await reviewer.goto(path);
    await expect(reviewer.getByTestId("access-denied")).toBeVisible();
    await expect(reviewer.getByTestId("activity-log")).toHaveCount(0);
  }
  await reviewer.context().close();

  const admin = await pageFor(browser, baseURL, "admin");
  const uid = await userId(email("admin"));
  const before = await deniedCount(uid, "page:asset");
  for (const path of [
    `/assets/${asset}`,
    leasePath(),
    `/cases/${LEASE}`,
    `/maintenance/${REQUEST}`,
  ]) {
    await admin.goto(path);
    await expect(admin.getByTestId("access-denied"), path).toBeVisible();
    await expect(admin.getByTestId("activity-log")).toHaveCount(0);
  }
  expect(await deniedCount(uid, "page:asset")).toBe(before + 1);
  await admin.context().close();
});

test("another company's people see no record and no log, and it is logged", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager", "b");
  const uid = await userId(email("manager", "b"));
  const before = {
    asset: await deniedCount(uid, "page:asset"),
    case: await deniedCount(uid, "page:case"),
    request: await deniedCount(uid, "page:maintenanceRequest"),
  };
  for (const path of [
    `/assets/${asset}`,
    leasePath(),
    `/cases/${LEASE}`,
    `/maintenance/${REQUEST}`,
  ]) {
    await manager.goto(path);
    await expect(manager.getByTestId("access-denied"), path).toBeVisible();
    await expect(manager.getByTestId("activity-log")).toHaveCount(0);
    await expect(manager.getByTestId("doc-activity")).toHaveCount(0);
  }
  expect(await deniedCount(uid, "page:asset")).toBe(before.asset + 1);
  expect(await deniedCount(uid, "page:case")).toBe(before.case + 1);
  expect(await deniedCount(uid, "page:maintenanceRequest")).toBe(before.request + 1);
  await manager.context().close();
});
