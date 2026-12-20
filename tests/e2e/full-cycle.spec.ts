import { randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import {
  email,
  expect,
  freshIp,
  one,
  pool,
  signIn,
  test,
  type RoleKey,
  clickNav,
} from "../support/e2e";
import { PNG } from "../support/files";

/**
 * Pilot preparation: the whole cycle the client's team will run, in one test.
 * An agent enters a new land plot with its deed image from a phone; it waits
 * for review and counts nowhere yet; the reviewer approves it; the owner then
 * sees it in the register with its white land fee.
 *
 * Figures: 6,000 m2 at SAR 500 in priority category 1, at the seeded 10%:
 * 6,000 x 500 x 10% = SAR 300,000.00 a year. The plot is removed afterwards.
 */

test.describe.configure({ mode: "serial" });

const CODE = `E2E-CYCLE-${randomUUID().slice(0, 6)}`;
let assetId = "";
let agentRow = "";
let oldReviewer: string | null = null;

async function as(browser: Browser, baseURL: string, role: RoleKey, phone = false): Promise<Page> {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
    ...(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {}),
  });
  const page = await context.newPage();
  await signIn(page, email(role));
  return page;
}

const plotRow = (page: Page) => page.locator('[data-testid="fees-plot"]', { hasText: CODE });

// As in the pilot setup: the admin gives agent A a default reviewer on the agents page.
test.beforeAll(async () => {
  const row = await one<{ agentId: string; defaultReviewerId: string | null }>(
    `SELECT a.id AS "agentId", a."defaultReviewerId" FROM "Agent" a
       JOIN "user" u ON u."agentId" = a.id WHERE u.email = $1`,
    [email("agent")],
  );
  agentRow = row.agentId;
  oldReviewer = row.defaultReviewerId;
  await pool.query(
    `UPDATE "Agent" SET "defaultReviewerId" = (SELECT id FROM "user" WHERE email = $2) WHERE id = $1`,
    [agentRow, email("reviewer")],
  );
});

test.afterAll(async () => {
  if (agentRow) {
    await pool.query(`UPDATE "Agent" SET "defaultReviewerId" = $2 WHERE id = $1`, [
      agentRow,
      oldReviewer,
    ]);
  }
  if (!assetId) return;
  const subs = `SELECT id FROM "Submission" WHERE "assetId" = $1`;
  await pool.query(`DELETE FROM "AiFieldMark" WHERE "submissionId" IN (${subs})`, [assetId]);
  await pool.query(`DELETE FROM "AiReadingCall" WHERE "assetId" = $1`, [assetId]);
  await pool.query(`DELETE FROM "Attachment" WHERE "assetId" = $1 OR "submissionId" IN (${subs})`, [
    assetId,
  ]);
  await pool.query(`DELETE FROM "Submission" WHERE "assetId" = $1`, [assetId]);
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [assetId]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [assetId]);
});

test("an agent's phone entry goes through review and reaches the owner with its fee", async ({
  browser,
  baseURL,
}) => {
  // 1. The agent enters a new plot from a phone, with the deed image.
  const ownerId = (
    await one<{ ownerId: string }>(`SELECT "ownerId" FROM "user" WHERE email = $1`, [
      email("owner"),
    ])
  ).ownerId;
  const agent = await as(browser, baseURL!, "agent", true);
  await agent.getByTestId("menu-open").click();
  await clickNav(agent, "intake");
  await expect(agent.getByTestId("page-intake")).toBeVisible();
  await agent.getByTestId("mode-new").click();
  await agent.getByTestId("intake-owner").selectOption(ownerId);
  await agent.getByTestId("intake-type").selectOption("LAND");
  await agent.getByTestId("intake-field-city").selectOption("riyadh");
  await agent.getByTestId("intake-field-code").fill(CODE);
  await agent.getByTestId("intake-field-areaSqm").fill("6000");
  await agent.getByTestId("intake-field-insideUrbanBoundary").selectOption("yes");
  await agent.getByTestId("intake-field-priorityCategory").selectOption("1");
  await agent.getByTestId("intake-field-pricePerSqm").fill("500");
  await agent.getByTestId("intake-file-DEED").setInputFiles({
    name: "deed.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await agent.getByTestId("intake-save").click();
  await expect(
    agent.locator(`[data-testid="outbox-entry"][data-label="${CODE}"]`).first(),
  ).toHaveAttribute("data-status", "sent", { timeout: 20_000 });
  await agent.context().close();

  const asset = await one<{ id: string; reviewStatus: string; files: string }>(
    `SELECT a.id, a."reviewStatus",
       (SELECT count(*) FROM "Attachment" f JOIN "Submission" s ON s.id = f."submissionId"
          WHERE s."assetId" = a.id) AS files
     FROM "Asset" a WHERE a.code = $1`,
    [CODE],
  );
  assetId = asset.id;
  expect(asset.reviewStatus).toBe("PENDING");
  expect(asset.files).toBe("1");

  // 2. Until it is approved, the plot counts in no fee.
  const manager = await as(browser, baseURL!, "manager");
  await manager.goto("/fees");
  await expect(plotRow(manager)).toHaveAttribute("data-status", "awaitingApproval");
  await expect(plotRow(manager).getByTestId("fees-plot-fee")).not.toContainText("300,000.00");
  await manager.context().close();

  // 3. The reviewer finds it in the queue and approves it.
  const reviewer = await as(browser, baseURL!, "reviewer");
  await reviewer.goto("/review");
  const row = reviewer.locator(`[data-testid="review-row"][data-code="${CODE}"]`);
  await expect(row).toBeVisible();
  await row.getByTestId("review-link").click();
  await expect(reviewer.getByTestId("page-review-asset")).toBeVisible();
  await reviewer.getByTestId("approve").click();
  await reviewer.waitForURL("**/review");
  await expect(reviewer.locator(`[data-testid="review-row"][data-code="${CODE}"]`)).toHaveCount(0);
  await reviewer.context().close();

  // 4. The owner sees the plot in the register and its yearly fee.
  const owner = await as(browser, baseURL!, "owner");
  await owner.goto("/assets");
  await expect(owner.locator(`[data-testid="tree-asset"][data-code="${CODE}"]`)).toBeVisible();
  await owner.goto("/fees");
  await expect(plotRow(owner)).toHaveAttribute("data-status", "due");
  await expect(plotRow(owner).getByTestId("fees-plot-fee")).toContainText("300,000.00");
  await owner.goto(`/assets/${assetId}`);
  await expect(owner.getByTestId("white-land-fee")).toContainText("300,000.00");
  await owner.context().close();

  // Every step is in the audit log under the person who did it.
  const steps = await pool.query<{ action: string; who: string }>(
    `SELECT l.action, u.email AS who FROM "AuditLog" l JOIN "user" u ON u.id = l."userId"
      WHERE l."entityId" = $1 ORDER BY l."createdAt"`,
    [assetId],
  );
  const who = steps.rows.map((r) => r.who);
  expect(who).toContain(email("agent"));
  expect(who).toContain(email("reviewer"));
});
