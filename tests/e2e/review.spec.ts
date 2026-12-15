import type { Browser, Page } from "@playwright/test";
import {
  assetId,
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
 * Phase 5: review on screen. An agent changes an approved asset and sends it
 * for review; the reviewer sees what changed, returns it with a reason; the
 * agent corrects and sends it again; the reviewer approves. Wrong roles and
 * other organizations are refused, and every step is in the audit log.
 *
 * Runs on A-LND-001 (agent A and reviewer A), reset to approved first.
 */

test.describe.configure({ mode: "serial" });

const CODE = "A-LND-001";
const REASON = "رقم الصك لا يطابق الصك المرفق";
let id = "";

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

async function status() {
  return (
    await one<{ reviewStatus: string }>(`SELECT "reviewStatus" FROM "Asset" WHERE id = $1`, [id])
  ).reviewStatus;
}

async function setCondition(page: Page, value: string) {
  const res = await page.request.patch(`/api/assets/${id}`, {
    data: { technicalCondition: value },
  });
  expect(res.status()).toBe(200);
}

test.beforeAll(async () => {
  id = await assetId(CODE);
  const agent = await one<{ agentId: string }>(`SELECT "agentId" FROM "user" WHERE email = $1`, [
    email("agent"),
  ]);
  const reviewer = await userId(email("reviewer"));
  await pool.query(
    `UPDATE "Asset" SET "reviewStatus" = 'APPROVED', "approvedAt" = now(), "approvedById" = $2,
       "agentId" = $3, "reviewerId" = $2, "technicalCondition" = 'GOOD',
       "submittedAt" = NULL, "submittedById" = NULL,
       "returnedAt" = NULL, "returnedById" = NULL, "returnReason" = NULL
     WHERE id = $1`,
    [id, reviewer, agent.agentId],
  );
});

test("the agent changes an approved asset and sends it for review", async ({ page }) => {
  await signIn(page, email("agent"));
  await page.goto(`/assets/${id}`);
  await expect(page.getByTestId("send-for-review")).toHaveCount(0);
  await setCondition(page, "POOR");
  await page.goto(`/assets/${id}`);
  await expect(page.getByTestId("review-status")).toHaveText("مسودة");
  await page.getByTestId("send-for-review").click();
  await expect(page.getByTestId("pending-banner")).toBeVisible();
  await expect(page.getByTestId("send-for-review")).toHaveCount(0);
  expect(await status()).toBe("PENDING");
});

test("the reviewer sees the change and returns the asset with a reason", async ({ page }) => {
  await signIn(page, email("reviewer"));
  await page.goto("/review");
  const row = page.locator(`[data-testid="review-row"][data-code="${CODE}"]`);
  await expect(row).toBeVisible();
  await row.getByTestId("review-link").click();
  await expect(page.getByTestId("page-review-asset")).toBeVisible();

  // Only the condition changed since the last approval.
  const field = page.locator('[data-testid="change-field"]');
  await expect(field).toHaveCount(1);
  await expect(field).toHaveAttribute("data-field", "technicalCondition");
  await expect(field.getByTestId("before")).toHaveText("جيدة");
  await expect(field.getByTestId("after")).toHaveText("سيئة");

  // A return needs a reason.
  await page.getByTestId("return").click();
  await expect(page.locator('[data-testid="return-form"] [role="alert"]')).toBeVisible();
  expect(await status()).toBe("PENDING");

  await page.getByTestId("return-reason").fill(REASON);
  await page.getByTestId("return").click();
  await page.waitForURL("**/review");
  await expect(page.locator(`[data-testid="review-row"][data-code="${CODE}"]`)).toHaveCount(0);
  expect(await status()).toBe("RETURNED");

  // A returned asset is not the reviewer's to edit.
  await page.goto(`/assets/${id}/edit`);
  await expect(page.getByTestId("access-denied")).toBeVisible();
});

test("the agent sees the reason, corrects the asset and sends it again", async ({ page }) => {
  await signIn(page, email("agent"));
  await page.goto(`/assets/${id}`);
  await expect(page.getByTestId("returned-banner")).toBeVisible();
  await expect(page.getByTestId("returned-reason")).toHaveText(REASON);
  await setCondition(page, "FAIR");
  await page.goto(`/assets/${id}`);
  await expect(page.getByTestId("returned-banner")).toHaveCount(0);
  await page.getByTestId("send-for-review").click();
  await expect(page.getByTestId("pending-banner")).toBeVisible();
});

test("approval: refused if the asset changed meanwhile; the manager's own changes need someone else", async ({
  page,
  browser,
  baseURL,
}) => {
  await signIn(page, email("reviewer"));
  await page.goto(`/review/${id}`);
  await expect(page.getByTestId("approve")).toBeVisible();

  // The manager corrects the asset while it waits; it stays waiting for review.
  const manager = await as(browser, baseURL!, "manager");
  await setCondition(manager, "GOOD");
  expect(await status()).toBe("PENDING");

  // The reviewer's screen is now out of date.
  await page.getByTestId("approve").click();
  await expect(page.getByTestId("form-error")).toBeVisible();
  expect(await status()).toBe("PENDING");

  // The manager changed it, so the manager cannot approve it.
  await manager.goto(`/review/${id}`);
  await expect(manager.getByTestId("needs-other-approver")).toBeVisible();
  await expect(manager.getByTestId("approve")).toHaveCount(0);
  await manager.context().close();

  // The reviewer reloads, sees the manager's change, and approves.
  await page.goto(`/review/${id}`);
  await expect(page.locator('[data-testid="change-field"]')).toHaveCount(3);
  await page.getByTestId("approve").click();
  await page.waitForURL("**/review");
  expect(await status()).toBe("APPROVED");

  await page.goto(`/review/${id}`);
  await expect(page.getByTestId("no-changes")).toBeVisible();
  await expect(page.getByTestId("approve")).toHaveCount(0);
});

test("wrong roles and other organizations are refused", async ({ page, browser, baseURL }) => {
  // Put the asset back in the queue so the forms can be captured.
  const agentPage = await as(browser, baseURL!, "agent");
  await setCondition(agentPage, "POOR");
  await agentPage.goto(`/assets/${id}`);
  const sendFields = await formFields(agentPage, '[data-testid="send-for-review-form"]');
  await agentPage.getByTestId("send-for-review").click();
  await expect(agentPage.getByTestId("pending-banner")).toBeVisible();

  await signIn(page, email("reviewer"));
  await page.goto(`/review/${id}`);
  const approveFields = await formFields(page, '[data-testid="approve-form"]');
  const returnFields = {
    ...(await formFields(page, '[data-testid="return-form"]')),
    reason: "x",
  };

  // The agent cannot approve or return, even by calling the actions directly.
  const agentId = await userId(email("agent"));
  const approveDenied = await deniedCount(agentId, "action:approveAsset");
  const returnDenied = await deniedCount(agentId, "action:returnAsset");
  await postAction(agentPage.request, `/review/${id}`, approveFields, baseURL!);
  await postAction(agentPage.request, `/review/${id}`, returnFields, baseURL!);
  expect(await deniedCount(agentId, "action:approveAsset")).toBe(approveDenied + 1);
  expect(await deniedCount(agentId, "action:returnAsset")).toBe(returnDenied + 1);
  await agentPage.goto("/review");
  await expect(agentPage.getByTestId("access-denied")).toBeVisible();
  await agentPage.context().close();

  // Finance cannot open the queue; the reviewer cannot send for review.
  const finance = await as(browser, baseURL!, "finance");
  await finance.goto(`/review/${id}`);
  await expect(finance.getByTestId("access-denied")).toBeVisible();
  await finance.context().close();
  const reviewerId = await userId(email("reviewer"));
  const sendDenied = await deniedCount(reviewerId, "action:sendForReview");
  await postAction(page.request, `/assets/${id}`, sendFields, baseURL!);
  expect(await deniedCount(reviewerId, "action:sendForReview")).toBe(sendDenied + 1);

  // Organization B's manager and reviewer cannot see or act on it.
  for (const role of ["manager", "reviewer"] as const) {
    const other = await as(browser, baseURL!, role, "b");
    await other.goto(`/review/${id}`);
    await expect(other.getByTestId("access-denied")).toBeVisible();
    const uid = await userId(email(role, "b"));
    const before = await deniedCount(uid, "action:approveAsset");
    await postAction(other.request, `/review/${id}`, approveFields, baseURL!);
    expect(await deniedCount(uid, "action:approveAsset")).toBe(before + 1);
    await other.context().close();
  }
  expect(await status()).toBe("PENDING");

  // Leave it approved for the specs that follow.
  await page.goto(`/review/${id}`);
  await page.getByTestId("approve").click();
  await page.waitForURL("**/review");
  expect(await status()).toBe("APPROVED");
});

test("done when: every review step is in the audit log with who did it", async () => {
  const rows = await pool.query<{ before: string; after: string; email: string }>(
    `SELECT a.before->>'reviewStatus' AS before, a.after->>'reviewStatus' AS after, u.email
     FROM "AuditLog" a JOIN "user" u ON u.id = a."userId"
     WHERE a.entity = 'Asset' AND a."entityId" = $1 AND a.action = 'UPDATE'
       AND a.before->>'reviewStatus' <> a.after->>'reviewStatus'
     ORDER BY a."createdAt"`,
    [id],
  );
  const steps = rows.rows.map((r) => `${r.before}>${r.after} ${r.email}`);
  expect(steps).toEqual(
    expect.arrayContaining([
      `APPROVED>DRAFT ${email("agent")}`,
      `DRAFT>PENDING ${email("agent")}`,
      `PENDING>RETURNED ${email("reviewer")}`,
      `RETURNED>DRAFT ${email("agent")}`,
      `PENDING>APPROVED ${email("reviewer")}`,
    ]),
  );
});

test("the change history shows review steps and hides tenant names; other organizations are refused", async ({
  page,
  browser,
  baseURL,
}) => {
  await signIn(page, email("agent"));
  await page.goto(`/assets/${id}`);
  await page.getByTestId("open-history").click();
  await expect(page.getByTestId("page-asset-history")).toBeVisible();
  const reason = page.locator('[data-testid="change-field"][data-field="returnReason"]');
  await expect(reason.first()).toBeVisible();
  await expect(page.getByText(REASON).first()).toBeVisible();
  await expect(
    page.locator('[data-testid="change-field"][data-field="reviewStatus"]').first(),
  ).toBeVisible();

  // A-BLD-001 has a lease entered on screen by the lease tests: its tenant
  // name is masked in the log, so it never appears in the history.
  const building = await assetId("A-BLD-001");
  await page.goto(`/assets/${building}/history`);
  await expect(page.locator('[data-testid="change"][data-entity="Lease"]').first()).toBeVisible();
  await expect(page.getByText("مستأجر اختبار")).toHaveCount(0);

  const other = await as(browser, baseURL!, "manager", "b");
  await other.goto(`/assets/${id}/history`);
  await expect(other.getByTestId("access-denied")).toBeVisible();
  await other.context().close();
});
