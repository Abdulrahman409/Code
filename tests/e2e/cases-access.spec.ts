import type { Browser, Page } from "@playwright/test";
import { PDF } from "../support/files";
import {
  deniedCount,
  email,
  expect,
  formFields,
  freshIp,
  one,
  postAction,
  pool,
  signIn,
  test,
  userId,
  type RoleKey,
} from "../support/e2e";

/**
 * Arrears cases: who may do what, and where (after-pilot item 3, step 3).
 *
 * Test data, all invented:
 * - On A-BLD-001 (owner A; agent A assigned): one lease 12,000 overdue since
 *   1 January 2020 (an automatic case), and one lease with rent 10 days late,
 *   under the 30-day threshold (opened by hand only).
 * - A second owner in company A with its own approved building, not assigned
 *   to agent A, and a lease far overdue: owner A and agent A must not see it.
 */

const P = "e2e-case-acc";
const LATE = `${P}-late`;
const SHORT = `${P}-short`;
const OTHER = `${P}-other`;
const NOTE = "ملاحظة سرية للاختبار لا تدخل السجل";
const STEP = "خطوة سرية للاختبار";

async function cleanUp() {
  const leases = [LATE, SHORT, OTHER].map((l) => `${l}-lease`);
  await pool.query(
    `DELETE FROM "Attachment" WHERE "caseContactId" IN
       (SELECT c.id FROM "CaseContact" c JOIN "ArrearsCase" a ON a.id = c."caseId" WHERE a."leaseId" = ANY($1))`,
    [leases],
  );
  await pool.query(
    `DELETE FROM "CaseContact" WHERE "caseId" IN (SELECT id FROM "ArrearsCase" WHERE "leaseId" = ANY($1))`,
    [leases],
  );
  await pool.query(`DELETE FROM "ArrearsCase" WHERE "leaseId" = ANY($1)`, [leases]);
  await pool.query(`DELETE FROM "Payment" WHERE "leaseId" = ANY($1)`, [leases]);
  await pool.query(`DELETE FROM "Lease" WHERE id = ANY($1)`, [leases]);
  await pool.query(`DELETE FROM "Unit" WHERE id LIKE $1`, [`${P}%`]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [`${P}-asset`]);
  await pool.query(`DELETE FROM "Owner" WHERE id = $1`, [`${P}-owner`]);
}

async function addLease(key: string, assetId: string, org: string, dueSql: string) {
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $2, $3, $4, 'SHOP', 'VACANT', now())`,
    [`${key}-unit`, org, assetId, key.toUpperCase()],
  );
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate",
       "annualRent", "paymentFrequency", "updatedAt")
     VALUES ($1, $2, $3, $4, ${dueSql}, '2099-12-31', 12000, 'ANNUAL', now())`,
    [`${key}-lease`, org, `${key}-unit`, `مستأجر ${key}`],
  );
  await pool.query(
    `INSERT INTO "Payment" (id, "organizationId", "leaseId", "dueDate", "amountDue", "updatedAt")
     VALUES ($1, $2, $3, ${dueSql}, 12000, now())`,
    [`${key}-pay`, org, `${key}-lease`],
  );
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await cleanUp();
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE code = 'A-BLD-001'`);
  const ref = await one<{ org: string; asset: string }>(
    `SELECT "organizationId" AS org, id AS asset FROM "Asset" WHERE code = 'A-BLD-001'`,
  );
  await pool.query(
    `UPDATE "Setting" SET value = '30' WHERE key = 'ARREARS_CASE_DAYS' AND "organizationId" = $1`,
    [ref.org],
  );
  await addLease(LATE, ref.asset, ref.org, `'2020-01-01'`);
  await addLease(SHORT, ref.asset, ref.org, `(now() AT TIME ZONE 'Asia/Riyadh')::date - 10`);

  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, 'مالك آخر للاختبار', now())`,
    [`${P}-owner`, ref.org],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, 'A-E2E-CASE-OTHER', 'BUILDING', 'APPROVED', now())`,
    [`${P}-asset`, ref.org, `${P}-owner`],
  );
  await addLease(OTHER, `${P}-asset`, ref.org, `'2020-01-01'`);
});
test.afterAll(cleanUp);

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

const contact = (page: Page, leaseId: string) =>
  page.request.post(`/api/leases/${leaseId}/case/contacts`, {
    multipart: { type: "CALL", date: "2026-01-01", note: "x", stage: "CONTACTED" },
  });
const close = (page: Page, leaseId: string) =>
  page.request.post(`/api/leases/${leaseId}/case/close`, { multipart: { reason: "PAID" } });
const openByHand = (page: Page, leaseId: string) =>
  page.request.post(`/api/leases/${leaseId}/case`);

test("a lease past the threshold has a case with nobody acting; one under it opens only by hand", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto("/cases");
  await expect(manager.getByTestId("case-row").filter({ hasText: `مستأجر ${LATE}` })).toHaveCount(
    1,
  );
  await expect(manager.getByTestId("case-row").filter({ hasText: `مستأجر ${SHORT}` })).toHaveCount(
    0,
  );

  await manager.goto(`/cases/${SHORT}-lease`);
  await expect(manager.getByTestId("no-case")).toBeVisible();
  await manager.getByTestId("case-open").click();
  await expect(manager.getByTestId("current-opened")).toHaveAttribute("data-automatic", "0");
  // A second open on the same lease is refused.
  expect((await openByHand(manager, `${SHORT}-lease`)).status()).toBe(400);
  await manager.context().close();
});

test("the agent's call and formal notice are audited without the note text", async ({
  browser,
  baseURL,
}) => {
  const agent = await pageFor(browser, baseURL, "agent");
  const call = await agent.request.post(`/api/leases/${LATE}-lease/case/contacts`, {
    multipart: { type: "CALL", date: "2026-12-01", note: NOTE, nextStep: STEP, stage: "CONTACTED" },
  });
  expect(call.status()).toBe(201);
  const notice = await agent.request.post(`/api/leases/${LATE}-lease/case/contacts`, {
    multipart: {
      type: "NOTICE",
      date: "2026-12-02",
      note: NOTE,
      stage: "NOTICE",
      notice: { name: "notice.pdf", mimeType: "application/pdf", buffer: PDF },
    },
  });
  expect(notice.status()).toBe(201);
  await agent.context().close();

  const audit = await pool.query(
    `SELECT entity, "before"::text AS b, "after"::text AS a FROM "AuditLog"
      WHERE entity IN ('ArrearsCase', 'CaseContact')
        AND ("entityId" IN (SELECT id FROM "ArrearsCase" WHERE "leaseId" = $1)
          OR "entityId" IN (SELECT c.id FROM "CaseContact" c JOIN "ArrearsCase" k ON k.id = c."caseId" WHERE k."leaseId" = $1))`,
    [`${LATE}-lease`],
  );
  const entities = new Set(audit.rows.map((r) => r.entity));
  expect(entities).toEqual(new Set(["ArrearsCase", "CaseContact"]));
  const text = audit.rows.map((r) => `${r.b ?? ""}${r.a ?? ""}`).join("\n");
  expect(text).not.toContain(NOTE);
  expect(text).not.toContain(STEP);
  const stage = await one<{ stage: string }>(
    `SELECT stage FROM "ArrearsCase" WHERE "leaseId" = $1 AND "closedAt" IS NULL`,
    [`${LATE}-lease`],
  );
  expect(stage.stage).toBe("NOTICE");
});

test("finance and the owner read the case but cannot work or close it", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["finance", "owner"] as const) {
    const page = await pageFor(browser, baseURL, role);
    await page.goto(`/cases/${LATE}-lease`);
    await expect(page.getByTestId("contact-item")).toHaveCount(2);
    await expect(page.getByTestId("contact-form")).toHaveCount(0);
    await expect(page.getByTestId("case-close-start")).toHaveCount(0);
    const file = await page.getByTestId("notice-file").getAttribute("href");
    expect((await page.request.get(file!)).status()).toBe(200);
    expect((await contact(page, `${LATE}-lease`)).status()).toBe(403);
    expect((await close(page, `${LATE}-lease`)).status()).toBe(403);
    expect((await openByHand(page, `${SHORT}-lease`)).status()).toBe(403);
    await page.context().close();
  }
});

test("the reviewer sees no cases and cannot open a notice file", async ({ browser, baseURL }) => {
  const file = await one<{ id: string }>(
    `SELECT a.id FROM "Attachment" a JOIN "CaseContact" c ON c.id = a."caseContactId"
       JOIN "ArrearsCase" k ON k.id = c."caseId" WHERE k."leaseId" = $1`,
    [`${LATE}-lease`],
  );
  const reviewer = await pageFor(browser, baseURL, "reviewer");
  const uid = await userId(email("reviewer"));
  const before = await deniedCount(uid, "page:cases");
  await reviewer.goto("/cases");
  await expect(reviewer.getByTestId("access-denied")).toBeVisible();
  expect(await deniedCount(uid, "page:cases")).toBe(before + 1);
  await reviewer.goto(`/cases/${LATE}-lease`);
  await expect(reviewer.getByTestId("access-denied")).toBeVisible();
  expect((await reviewer.request.get(`/api/attachments/${file.id}`)).status()).toBe(403);
  expect((await contact(reviewer, `${LATE}-lease`)).status()).toBe(403);
  await expect(reviewer.getByTestId("nav-cases")).toHaveCount(0);
  await reviewer.context().close();
});

test("the agent and the owner do not see another owner's property; the manager does", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto("/cases");
  await expect(manager.getByTestId("case-row").filter({ hasText: `مستأجر ${OTHER}` })).toHaveCount(
    1,
  );
  await manager.context().close();

  for (const role of ["agent", "owner"] as const) {
    const page = await pageFor(browser, baseURL, role);
    await page.goto("/cases");
    await expect(page.getByTestId("page-cases")).toBeVisible();
    await expect(page.getByTestId("case-row").filter({ hasText: `مستأجر ${OTHER}` })).toHaveCount(
      0,
    );
    await page.goto(`/cases/${OTHER}-lease`);
    await expect(page.getByTestId("access-denied")).toBeVisible();
    await page.context().close();
  }
  const agent = await pageFor(browser, baseURL, "agent");
  expect((await contact(agent, `${OTHER}-lease`)).status()).toBe(403);
  expect((await openByHand(agent, `${OTHER}-lease`)).status()).toBe(403);
  await agent.context().close();
});

test("another company's people are refused on every case route, and it is logged", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager", "b");
  const uid = await userId(email("manager", "b"));
  const before = {
    contact: await deniedCount(uid, "route:cases.contact"),
    close: await deniedCount(uid, "route:cases.close"),
    open: await deniedCount(uid, "route:cases.open"),
    page: await deniedCount(uid, "page:case"),
  };
  expect((await contact(manager, `${LATE}-lease`)).status()).toBe(403);
  expect((await close(manager, `${LATE}-lease`)).status()).toBe(403);
  expect((await openByHand(manager, `${SHORT}-lease`)).status()).toBe(403);
  await manager.goto(`/cases/${LATE}-lease`);
  await expect(manager.getByTestId("access-denied")).toBeVisible();
  await manager.goto("/cases");
  await expect(manager.getByTestId("case-row").filter({ hasText: `مستأجر ${LATE}` })).toHaveCount(
    0,
  );
  expect(await deniedCount(uid, "route:cases.contact")).toBe(before.contact + 1);
  expect(await deniedCount(uid, "route:cases.close")).toBe(before.close + 1);
  expect(await deniedCount(uid, "route:cases.open")).toBe(before.open + 1);
  expect(await deniedCount(uid, "page:case")).toBe(before.page + 1);
  await manager.context().close();

  const owner = await pageFor(browser, baseURL, "owner", "b");
  await owner.goto("/cases");
  await expect(owner.getByTestId("case-row").filter({ hasText: `مستأجر ${LATE}` })).toHaveCount(0);
  await owner.context().close();
});

test("only the portfolio manager closes; the case is kept, not deleted", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["agent", "finance", "owner", "reviewer", "admin"] as const) {
    const page = await pageFor(browser, baseURL, role);
    expect((await close(page, `${LATE}-lease`)).status(), role).toBe(403);
    await page.context().close();
  }
  const manager = await pageFor(browser, baseURL, "manager");
  expect((await close(manager, `${LATE}-lease`)).status()).toBe(200);
  await manager.context().close();
  const kept = await one<{ n: number; reason: string }>(
    `SELECT count(*)::int AS n, max("closeReason"::text) AS reason FROM "ArrearsCase" WHERE "leaseId" = $1`,
    [`${LATE}-lease`],
  );
  expect(kept).toEqual({ n: 1, reason: "PAID" });
});

test("the days late: the admin sets it in Settings, the manager on the cases page, nobody else", async ({
  browser,
  baseURL,
}) => {
  const daysNow = async () =>
    (
      await one<{ value: string }>(
        `SELECT value FROM "Setting" WHERE key = 'ARREARS_CASE_DAYS'
           AND "organizationId" = (SELECT "organizationId" FROM "Asset" WHERE code = 'A-BLD-001')`,
      )
    ).value.replace(/\.0+$/, "");

  const admin = await pageFor(browser, baseURL, "admin");
  await admin.goto("/settings");
  const adminForm = admin.getByTestId("case-days-form");
  await adminForm.locator('input[name="days"]').fill("45");
  await admin.getByTestId("case-days-save").click();
  await expect(admin.getByTestId("case-days-saved")).toBeVisible();
  expect(await daysNow()).toBe("45");
  await admin.context().close();

  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto("/cases");
  const form = manager.getByTestId("case-days-form");
  await expect(form.locator('input[name="days"]')).toHaveValue("45");
  const fields = { ...(await formFields(manager, '[data-testid="case-days-form"]')), days: "7" };
  await form.locator('input[name="days"]').fill("30");
  await manager.getByTestId("case-days-save").click();
  await expect(manager.getByTestId("case-days-saved")).toBeVisible();
  expect(await daysNow()).toBe("30");
  await manager.context().close();

  for (const role of ["agent", "finance", "owner", "reviewer"] as const) {
    const page = await pageFor(browser, baseURL, role);
    if (role !== "reviewer") {
      await page.goto("/cases");
      await expect(page.getByTestId("case-days-form")).toHaveCount(0);
    }
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:updateCaseDays");
    await postAction(page.request, "/cases", fields, baseURL!);
    expect(await deniedCount(uid, "action:updateCaseDays"), role).toBe(before + 1);
    await page.context().close();
  }
  expect(await daysNow()).toBe("30");
});
