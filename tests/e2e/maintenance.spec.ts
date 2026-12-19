import type { Browser, Page } from "@playwright/test";
import { PDF, PNG } from "../support/files";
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
 * Maintenance staff screens (after-pilot item 1, step 2), from the "done when":
 * - An agent raises a request on an assigned property, sends it below the
 *   limit, records the visit and finishes it; the expense appears on the property.
 * - Above the limit the order waits until the portfolio manager approves; nobody else can.
 * - Late visits and costs above the agreed price are flagged on the list and the contractor's page.
 * - Reviewers see nothing; another company's IDs are refused and logged; the
 *   description never appears in the audit log.
 *
 * All test data is invented.
 */

const P = "e2e-mnt";
const CONTRACTOR = `${P}-مقاول`;
const SECRET = "وصف سري للاختبار 0550000000";

test.describe.configure({ mode: "serial" });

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

async function cleanUp() {
  const ids = `SELECT id FROM "MaintenanceRequest" WHERE description LIKE '%للاختبار%'`;
  const expenses = `SELECT "expenseId" FROM "MaintenanceRequest" WHERE description LIKE '%للاختبار%' AND "expenseId" IS NOT NULL`;
  await pool.query(`DELETE FROM "Attachment" WHERE "maintenanceRequestId" IN (${ids})`);
  const exp = await pool.query<{ expenseId: string }>(expenses);
  await pool.query(`DELETE FROM "MaintenanceRequest" WHERE description LIKE '%للاختبار%'`);
  if (exp.rows.length) {
    await pool.query(`DELETE FROM "Expense" WHERE id = ANY($1)`, [
      exp.rows.map((r) => r.expenseId),
    ]);
  }
  await pool.query(
    `DELETE FROM "ContractorRate" WHERE "contractorId" IN (SELECT id FROM "Contractor" WHERE name LIKE '${P}%')`,
  );
  await pool.query(`DELETE FROM "Contractor" WHERE name LIKE '${P}%'`);
}

test.beforeAll(async () => {
  await cleanUp();
  await pool.query(`UPDATE "Setting" SET value = '5000' WHERE key = 'MAINTENANCE_APPROVAL_LIMIT'`);
});
test.afterAll(cleanUp);

const assetId = async (code: string) =>
  (await one<{ id: string }>(`SELECT id FROM "Asset" WHERE code = $1`, [code])).id;

async function raise(page: Page, code: string, description: string, withPhoto = false) {
  await page.goto("/maintenance");
  await page.getByTestId("request-new").click();
  const form = page.getByTestId("request-form");
  await form.locator('select[name="assetId"]').selectOption({ label: code });
  await form.locator('select[name="jobTypeId"]').selectOption({ label: "سباكة" });
  await form.locator('textarea[name="description"]').fill(description);
  if (withPhoto) {
    await form.locator('input[name="photos"]').setInputFiles({
      name: "leak.png",
      mimeType: "image/png",
      buffer: PNG,
    });
  }
  await page.getByTestId("request-submit").click();
  await expect(page.getByTestId("page-request")).toBeVisible();
  return page.url().split("/").pop()!;
}

async function order(page: Page, estimate: string) {
  const form = page.getByTestId("order-form");
  await form.locator('select[name="contractorId"]').selectOption({ label: CONTRACTOR });
  await expect(page.getByTestId("order-rate")).toBeVisible();
  await form.locator('input[name="estimatedCost"]').fill(estimate);
  await page.getByTestId("order-submit").click();
}

/** The property's expenses on the net income page, in halalas. */
async function netExpenses(page: Page, code: string) {
  await page.goto("/net-income");
  const text = await page
    .locator(`[data-testid="ni-row"][data-code="${code}"]`)
    .getByTestId("ni-row-expenses")
    .innerText({ timeout: 10_000 });
  return Math.round(Number(text.replace("ر.س", "").replace(/[^\d.]/g, "")) * 100);
}

let doneId = "";
let restoreReview = "";
test.afterAll(async () => {
  if (restoreReview) {
    await pool.query(
      `UPDATE "Asset" SET "reviewStatus" = $1::"ReviewStatus" WHERE code = 'A-BLD-001'`,
      [restoreReview],
    );
  }
});
let waitingId = "";

test("the manager adds a contractor with an agreed price; others cannot", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto("/maintenance/contractors");
  await manager.getByTestId("contractor-new").click();
  const form = manager.getByTestId("contractor-form");
  await form.locator('input[name="name"]').fill(CONTRACTOR);
  await form.locator('input[name="phone"]').fill("0500000000");
  await manager.getByTestId("contractor-save").click();
  const card = manager.locator(`[data-contractor="${CONTRACTOR}"]`);
  await expect(card).toBeVisible();

  const rate = card.getByTestId("rate-form");
  await rate.locator('select[name="jobTypeId"]').selectOption({ label: "سباكة" });
  await rate.locator('input[name="agreedPrice"]').fill("300");
  await rate.locator('input[name="responseHours"]').fill("24");
  await card.getByTestId("rate-save").click();
  await expect(card.locator('[data-testid="rate-row"][data-job="سباكة"]')).toBeVisible();
  // Captured from a fresh page: a form re-drawn after saving loses its action fields.
  await manager.reload();
  const rateFields = await formFields(
    manager,
    `[data-contractor="${CONTRACTOR}"] [data-testid="rate-form"]`,
  );
  await manager.context().close();
  const plumbing = await one<{ id: string }>(
    `SELECT j.id FROM "JobType" j JOIN "Contractor" c ON c."organizationId" = j."organizationId"
       WHERE c.name = $1 AND j.name = 'سباكة'`,
    [CONTRACTOR],
  );

  // An agent, finance and the owner cannot set prices; the call is refused and logged.
  for (const role of ["agent", "finance", "owner"] as const) {
    const page = await pageFor(browser, baseURL, role);
    await page.goto("/maintenance/contractors");
    await expect(page.getByTestId("contractor-new")).toHaveCount(0);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:saveContractorRate");
    await postAction(
      page.request,
      "/maintenance/contractors",
      { ...rateFields, jobTypeId: plumbing.id, agreedPrice: "1", responseHours: "1" },
      baseURL!,
    );
    expect(await deniedCount(uid, "action:saveContractorRate"), role).toBe(before + 1);
    await page.context().close();
  }
  const kept = await one<{ price: string }>(
    `SELECT r."agreedPrice"::text AS price FROM "ContractorRate" r JOIN "Contractor" c ON c.id = r."contractorId" WHERE c.name = $1`,
    [CONTRACTOR],
  );
  expect(kept.price).toBe("300.00");
});

test("an agent raises a request, sends it below the limit, records the visit and finishes it", async ({
  browser,
  baseURL,
}) => {
  // Net income lists approved properties only. Earlier specs may have sent
  // the building back to review, so approve it here and restore it after.
  const was = await one<{ s: string }>(
    `SELECT "reviewStatus"::text AS s FROM "Asset" WHERE code = 'A-BLD-001'`,
  );
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE code = 'A-BLD-001'`);
  restoreReview = was.s;
  // Net income before, as finance sees it.
  const before = await pageFor(browser, baseURL, "finance");
  const expensesBefore = await netExpenses(before, "A-BLD-001");
  await before.context().close();

  const agent = await pageFor(browser, baseURL, "agent");
  doneId = await raise(agent, "A-BLD-001", `تسرب مياه ${SECRET}`, true);
  await expect(agent.getByTestId("request-status")).toHaveAttribute("class", /badge-info/);
  await expect(agent.getByTestId("request-photos").locator("img")).toHaveCount(1);
  const photo = await agent.getByTestId("request-photos").locator("img").getAttribute("src");
  expect((await agent.request.get(photo!)).status()).toBe(200);

  await order(agent, "400");
  await expect(agent.getByTestId("page-request")).toHaveAttribute("data-status", "SENT");
  await expect(agent.getByTestId("order-due")).toBeVisible();

  // A visit in the future is refused by the server too (the field also stops it).
  const future = await agent.request.post(`/api/maintenance/${doneId}/visit`, {
    multipart: { visitedAt: "2099-01-01T10:00" },
  });
  expect(future.status()).toBe(400);
  expect((await future.json()).fieldErrors).toEqual({ visitedAt: "visitFuture" });
  await agent.getByTestId("visit-submit").click();
  await expect(agent.getByTestId("page-request")).toHaveAttribute("data-status", "VISITED");

  // Finishing needs the invoice.
  const done = agent.getByTestId("done-form");
  await done.locator('input[name="finalCost"]').fill("350");
  await agent.getByTestId("done-submit").click();
  await expect(agent.getByTestId("done-error-invoice")).toBeVisible();
  await done.locator('input[name="invoice"]').setInputFiles({
    name: "invoice.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await agent.getByTestId("done-submit").click();
  await expect(agent.getByTestId("page-request")).toHaveAttribute("data-status", "DONE");
  // 350 is above the agreed 300.
  await expect(agent.getByTestId("flag-over")).toBeVisible();
  await agent.context().close();

  const saved = await one<{ status: string; amount: string; type: string; invoices: number }>(
    `SELECT m.status::text, e.amount::text, e.type::text,
       (SELECT count(*)::int FROM "Attachment" a WHERE a."expenseId" = e.id AND a.kind = 'INVOICE') AS invoices
     FROM "MaintenanceRequest" m JOIN "Expense" e ON e.id = m."expenseId" WHERE m.id = $1`,
    [doneId],
  );
  expect(saved).toEqual({ status: "DONE", amount: "350.00", type: "MAINTENANCE", invoices: 1 });

  // The expense, with its invoice, is on the property for finance.
  const finance = await pageFor(browser, baseURL, "finance");
  await finance.goto(`/assets/${await assetId("A-BLD-001")}`);
  await expect(finance.getByTestId("expenses-section")).toContainText("350.00");
  // It counts in net income.
  expect(await netExpenses(finance, "A-BLD-001")).toBe(expensesBefore + 35_000);

  // Finance can still correct the expense; net income follows.
  const expenseId = (
    await one<{ id: string }>(`SELECT "expenseId" AS id FROM "MaintenanceRequest" WHERE id = $1`, [
      doneId,
    ])
  ).id;
  await finance.goto(`/assets/${await assetId("A-BLD-001")}`);
  const row = finance.locator(`[data-testid="expense-row"][data-id="${expenseId}"]`);
  await row.getByTestId("expense-edit").click();
  const edit = finance.getByTestId("expense-edit-form");
  await edit.locator('input[name="amount"]').fill("320");
  await edit.getByTestId("expense-submit").click();
  await expect(row.getByTestId("expense-amount")).toContainText("320.00");
  expect(await netExpenses(finance, "A-BLD-001")).toBe(expensesBefore + 32_000);
  await finance.context().close();
});

test("above the limit the order waits; only the manager approves", async ({ browser, baseURL }) => {
  const agent = await pageFor(browser, baseURL, "agent");
  waitingId = await raise(agent, "A-BLD-001", `إصلاح كبير ${SECRET}`);
  await order(agent, "6000");
  await expect(agent.getByTestId("page-request")).toHaveAttribute(
    "data-status",
    "WAITING_APPROVAL",
  );
  await expect(agent.getByTestId("waiting-manager")).toBeVisible();
  await expect(agent.getByTestId("approve-submit")).toHaveCount(0);

  // Placing the order again with a lower estimate does not skip the approval.
  const again = await agent.request.post(`/api/maintenance/${waitingId}/order`, {
    multipart: {
      contractorId: (
        await one<{ id: string }>(`SELECT id FROM "Contractor" WHERE name = $1`, [CONTRACTOR])
      ).id,
      estimatedCost: "10",
    },
  });
  expect(again.status()).toBe(400);
  await agent.context().close();

  for (const role of ["agent", "finance", "owner", "reviewer"] as const) {
    const page = await pageFor(browser, baseURL, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "route:maintenance.approve");
    const res = await page.request.post(`/api/maintenance/${waitingId}/approve`);
    expect(res.status(), role).toBe(403);
    expect(await deniedCount(uid, "route:maintenance.approve"), role).toBe(before + 1);
    await page.context().close();
  }
  const still = await one<{ status: string }>(
    `SELECT status::text FROM "MaintenanceRequest" WHERE id = $1`,
    [waitingId],
  );
  expect(still.status).toBe("WAITING_APPROVAL");

  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto(`/maintenance/${waitingId}`);
  await manager.getByTestId("approve-submit").click();
  await expect(manager.getByTestId("page-request")).toHaveAttribute("data-status", "SENT");
  await expect(manager.getByTestId("order-approved")).toBeVisible();
  await manager.context().close();
});

test("late visits and costs above the agreed price are flagged on the list and the contractor's page", async ({
  browser,
  baseURL,
}) => {
  // The approved order was sent 30 hours ago and not visited: past its 24 hours.
  await pool.query(
    `UPDATE "MaintenanceRequest" SET "sentAt" = now() - interval '30 hours' WHERE id = $1`,
    [waitingId],
  );
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto("/maintenance");
  const late = manager.locator(`[data-testid="request-row"][data-id="${waitingId}"]`);
  await expect(late.getByTestId("flag-late")).toBeVisible();
  // Late requests come first.
  await expect(manager.getByTestId("request-row").first()).toHaveAttribute("data-id", waitingId);
  const finished = manager.locator(`[data-testid="closed-request-row"][data-id="${doneId}"]`);
  await expect(finished.getByTestId("flag-over")).toBeVisible();

  await manager.goto("/maintenance/contractors");
  const card = manager.locator(`[data-contractor="${CONTRACTOR}"]`);
  await expect(card.getByTestId("stat-late")).toHaveText("1");
  await expect(card.getByTestId("stat-over")).toContainText("1");
  await manager.getByRole("link", { name: CONTRACTOR }).click();
  await expect(manager.getByTestId("page-contractor")).toBeVisible();
  await expect(
    manager
      .locator(`[data-testid="contractor-order"][data-id="${waitingId}"]`)
      .getByTestId("flag-late"),
  ).toBeVisible();
  await expect(
    manager
      .locator(`[data-testid="contractor-order"][data-id="${doneId}"]`)
      .getByTestId("flag-over"),
  ).toBeVisible();
  await manager.context().close();
});

test("cancelling keeps the request with its reason", async ({ browser, baseURL }) => {
  const agent = await pageFor(browser, baseURL, "agent");
  await agent.goto(`/maintenance/${waitingId}`);
  await agent.getByTestId("cancel-start").click();
  await agent.getByTestId("cancel-submit").click();
  await expect(agent.getByTestId("cancel-error-reason")).toBeVisible();
  await agent.getByTestId("cancel-form").locator("textarea").fill("المستأجر أصلحه بنفسه للاختبار");
  await agent.getByTestId("cancel-submit").click();
  await expect(agent.getByTestId("page-request")).toHaveAttribute("data-status", "CANCELLED");
  await expect(agent.getByTestId("cancel-reason")).toBeVisible();
  await agent.context().close();
});

test("reviewers see nothing, agents only their properties, and other companies are refused", async ({
  browser,
  baseURL,
}) => {
  // The reviewer has no maintenance page, no request page and no photos.
  const reviewer = await pageFor(browser, baseURL, "reviewer");
  await reviewer.goto("/maintenance");
  await expect(reviewer.getByTestId("access-denied")).toBeVisible();
  await reviewer.goto(`/maintenance/${doneId}`);
  await expect(reviewer.getByTestId("access-denied")).toBeVisible();
  const photo = await one<{ id: string }>(
    `SELECT id FROM "Attachment" WHERE "maintenanceRequestId" = $1 AND kind = 'MAINTENANCE_PHOTO'`,
    [doneId],
  );
  expect((await reviewer.request.get(`/api/attachments/${photo.id}`)).status()).toBe(403);
  const ruid = await userId(email("reviewer"));
  const rBefore = await deniedCount(ruid, "route:maintenance.create");
  expect(
    (
      await reviewer.request.post("/api/maintenance", {
        multipart: { assetId: await assetId("A-BLD-001"), jobTypeId: "x", description: "x" },
      })
    ).status(),
  ).toBe(403);
  expect(await deniedCount(ruid, "route:maintenance.create")).toBe(rBefore + 1);
  await reviewer.context().close();

  // Agent A is not assigned to A-WHS-001: it is not offered, and a direct call is refused.
  const agent = await pageFor(browser, baseURL, "agent");
  await agent.goto("/maintenance");
  await agent.getByTestId("request-new").click();
  await expect(
    agent
      .getByTestId("request-form")
      .locator('select[name="assetId"] option', { hasText: "A-WHS-001" }),
  ).toHaveCount(0);
  const jobType = await one<{ id: string }>(
    `SELECT j.id FROM "JobType" j JOIN "Asset" a ON a."organizationId" = j."organizationId" WHERE a.code = 'A-BLD-001' LIMIT 1`,
  );
  const auid = await userId(email("agent"));
  const aBefore = await deniedCount(auid, "route:maintenance.create");
  const res = await agent.request.post("/api/maintenance", {
    multipart: {
      assetId: await assetId("A-WHS-001"),
      jobTypeId: jobType.id,
      description: `محاولة ${SECRET}`,
    },
  });
  expect(res.status()).toBe(403);
  expect(await deniedCount(auid, "route:maintenance.create")).toBe(aBefore + 1);
  await agent.context().close();

  // Company B's manager cannot open, move or cancel company A's request.
  const managerB = await pageFor(browser, baseURL, "manager", "b");
  await managerB.goto(`/maintenance/${doneId}`);
  await expect(managerB.getByTestId("access-denied")).toBeVisible();
  const buid = await userId(email("manager", "b"));
  for (const step of ["accept", "approve", "cancel"]) {
    const before = await deniedCount(buid, `route:maintenance.${step}`);
    const r = await managerB.request.post(`/api/maintenance/${doneId}/${step}`, {
      multipart: { reason: "x" },
    });
    expect(r.status(), step).toBe(403);
    expect(await deniedCount(buid, `route:maintenance.${step}`), step).toBe(before + 1);
  }
  await managerB.goto("/maintenance");
  await expect(managerB.locator(`[data-id="${doneId}"]`)).toHaveCount(0);
  await managerB.context().close();

  // The description never reaches the audit log.
  const leaked = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "AuditLog" WHERE "entityId" IN ($1, $2)
       AND (before::text LIKE '%0550000000%' OR after::text LIKE '%0550000000%')`,
    [doneId, waitingId],
  );
  expect(leaked.n).toBe(0);
  const logged = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "AuditLog" WHERE "entityId" = $1`,
    [doneId],
  );
  expect(logged.n).toBeGreaterThan(0);
});
