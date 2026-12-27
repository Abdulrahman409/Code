import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  deniedCount,
  email,
  expect,
  formFields,
  hydrated,
  one,
  pool,
  postAction,
  signIn,
  test,
  userId,
} from "../support/e2e";
import { PNG } from "../support/files";

/**
 * Each agent's reviewer for phone entries (decided 17 December 2026): a new
 * asset an agent sends from the phone goes to the reviewer the portfolio
 * manager set for that agent; without one it waits for the manager. Only the
 * portfolio manager sets it, and only within their organization.
 */

const FORM = '[data-testid="agent-reviewer-form"]';

async function agentA1() {
  return (await one<{ id: string }>(`SELECT id FROM "Agent" WHERE name = 'وكيل A1'`)).id;
}

async function reviewerOf(agentId: string) {
  return (
    await one<{ r: string | null }>(`SELECT "defaultReviewerId" AS r FROM "Agent" WHERE id = $1`, [
      agentId,
    ])
  ).r;
}

async function setReviewer(agentId: string, reviewerId: string | null) {
  await one(`UPDATE "Agent" SET "defaultReviewerId" = $2 WHERE id = $1 RETURNING id`, [
    agentId,
    reviewerId,
  ]);
}

function rowForm(page: Page, agentId: string) {
  return page.locator(`[data-agent-id="${agentId}"] ${FORM}`);
}

/** The agent sends a new land asset from the phone route; returns its code. */
async function sendNewAsset(page: Page) {
  const owner = await one<{ id: string }>(
    `SELECT o.id FROM "Owner" o JOIN "Asset" a ON a."ownerId" = o.id WHERE a.code = 'A-LND-001'`,
  );
  const id = randomUUID();
  const code = `A-E2E-REV-${id.slice(0, 8)}`;
  const res = await page.request.post("/api/intake", {
    multipart: {
      entry: JSON.stringify({
        clientRequestId: id,
        assetId: null,
        newAsset: { ownerId: owner.id, type: "LAND" },
        values: { code, city: "riyadh", district: "النرجس" },
      }),
      kind: "PHOTO",
      file: { name: "site.png", mimeType: "image/png", buffer: PNG },
    },
  });
  expect(res.status()).toBe(201);
  return code;
}

async function assetReviewer(code: string) {
  return await one<{ asset: string | null; submission: string | null }>(
    `SELECT a."reviewerId" AS asset, s."reviewerId" AS submission
       FROM "Asset" a JOIN "Submission" s ON s."assetId" = a.id WHERE a.code = $1`,
    [code],
  );
}

test.afterEach(async () => {
  await setReviewer(await agentA1(), null);
});

/** Removes the assets these tests send, so other specs see the seed data only. */
test.afterAll(async () => {
  const ids = (
    await pool.query<{ id: string }>(`SELECT id FROM "Asset" WHERE code LIKE 'A-E2E-REV-%'`)
  ).rows.map((r) => r.id);
  if (ids.length === 0) return;
  await pool.query(
    `DELETE FROM "AiFieldMark" WHERE "submissionId" IN (SELECT id FROM "Submission" WHERE "assetId" = ANY($1))`,
    [ids],
  );
  await pool.query(`DELETE FROM "AiReadingCall" WHERE "assetId" = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM "Attachment" WHERE "assetId" = ANY($1)`, [ids]);
  await pool.query(
    `DELETE FROM "Attachment" WHERE "submissionId" IN (SELECT id FROM "Submission" WHERE "assetId" = ANY($1))`,
    [ids],
  );
  await pool.query(`DELETE FROM "Submission" WHERE "assetId" = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM "LandDetails" WHERE "assetId" = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM "Asset" WHERE id = ANY($1)`, [ids]);
});

test("a phone entry goes to the agent's reviewer and shows in that reviewer's queue", async ({
  page,
  browser,
}) => {
  const agent = await agentA1();
  const reviewer = await userId(email("reviewer"));

  await signIn(page, email("manager"));
  await page.goto("/agents");
  await expect(page.getByTestId("page-agents")).toBeVisible();
  await rowForm(page, agent).locator("select").selectOption(reviewer);
  await rowForm(page, agent).locator('button[type="submit"]').click();
  await expect(rowForm(page, agent).getByTestId("action-result")).toHaveText("تم الحفظ.");
  expect(await reviewerOf(agent)).toBe(reviewer);

  const agentContext = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": "10.210.1.1" },
  });
  const agentPage = await agentContext.newPage();
  await signIn(agentPage, email("agent"));
  const code = await sendNewAsset(agentPage);
  await agentContext.close();
  expect(await assetReviewer(code)).toEqual({ asset: reviewer, submission: reviewer });

  const reviewerContext = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": "10.210.1.2" },
  });
  const reviewerPage = await reviewerContext.newPage();
  await signIn(reviewerPage, email("reviewer"));
  await reviewerPage.goto("/review");
  await expect(reviewerPage.getByText(code)).toBeVisible();
  await reviewerContext.close();
});

test("without a reviewer set, a phone entry waits for the portfolio manager", async ({ page }) => {
  await setReviewer(await agentA1(), null);
  await signIn(page, email("agent"));
  const code = await sendNewAsset(page);
  expect(await assetReviewer(code)).toEqual({ asset: null, submission: null });
});

/**
 * Decided 20 December 2026: an asset with no reviewer takes the agent's
 * reviewer when the manager assigns the agent, or when the agent's reviewer
 * is set afterwards. The manager's own entries and imports arrive with no
 * reviewer, and the manager cannot approve them, so without this they would
 * wait in a queue no reviewer sees.
 */
const ASSIGN = '[data-testid="assign-agent-form"]';

async function assign(page: Page, code: string, agentId: string) {
  const asset = await one<{ id: string }>(`SELECT id FROM "Asset" WHERE code = $1`, [code]);
  await page.goto(`/assets/${asset.id}`);
  await page.locator(`${ASSIGN} select[name="agentId"]`).selectOption(agentId);
  await page.locator(`${ASSIGN} button[type="submit"]`).click();
  await expect(page.locator(ASSIGN).getByTestId("action-result")).toHaveText("تم الحفظ.");
}

test("assigning an agent gives an asset with no reviewer that agent's reviewer", async ({
  page,
  browser,
}) => {
  const agent = await agentA1();
  const reviewer = await userId(email("reviewer"));
  await setReviewer(agent, reviewer);

  await signIn(page, email("manager"));
  const code = await sendNewAsset(page);
  expect((await assetReviewer(code)).asset).toBeNull();
  await assign(page, code, agent);
  expect((await assetReviewer(code)).asset).toBe(reviewer);

  // The reviewer now finds the manager's entry in their queue.
  const context = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": "10.210.1.3" },
  });
  const reviewerPage = await context.newPage();
  await signIn(reviewerPage, email("reviewer"));
  await reviewerPage.goto("/review");
  await expect(reviewerPage.getByText(code)).toBeVisible();
  await context.close();
});

test("setting an agent's reviewer later reaches that agent's waiting assets", async ({ page }) => {
  const agent = await agentA1();
  const reviewer = await userId(email("reviewer"));
  await setReviewer(agent, null);

  await signIn(page, email("manager"));
  const code = await sendNewAsset(page);
  await assign(page, code, agent);
  expect((await assetReviewer(code)).asset).toBeNull();

  await page.goto("/agents");
  await rowForm(page, agent).locator("select").selectOption(reviewer);
  await rowForm(page, agent).locator('button[type="submit"]').click();
  await expect(rowForm(page, agent).getByTestId("action-result")).toHaveText("تم الحفظ.");
  expect((await assetReviewer(code)).asset).toBe(reviewer);
});

test("a reviewer from another organization cannot be set", async ({ page }) => {
  const agent = await agentA1();
  const reviewerB = await userId(email("reviewer", "b"));

  await signIn(page, email("manager"));
  await page.goto("/agents");
  await hydrated(page, `[data-agent-id="${agent}"] ${FORM} select`);
  await rowForm(page, agent)
    .locator("select")
    .evaluate((el, id) => {
      const option = document.createElement("option");
      option.value = id;
      el.appendChild(option);
      (el as HTMLSelectElement).value = id;
    }, reviewerB);
  await rowForm(page, agent).locator('button[type="submit"]').click();
  // Users of another organization are not visible, so it reads as an unknown reviewer.
  await expect(rowForm(page, agent).getByTestId("action-result")).toHaveText(
    "البيانات المدخلة غير صحيحة.",
  );
  expect(await reviewerOf(agent)).toBeNull();
});

test("another organization's agent cannot be changed", async ({ page }) => {
  const agentB = (await one<{ id: string }>(`SELECT id FROM "Agent" WHERE name = 'وكيل B1'`)).id;
  const before = await reviewerOf(agentB);
  const manager = await userId(email("manager"));
  const denied = await deniedCount(manager, "action:setAgentReviewer");
  const agent = await agentA1();

  await signIn(page, email("manager"));
  await page.goto("/agents");
  await hydrated(page, `[data-agent-id="${agent}"] ${FORM} input[name="agentId"]`);
  await rowForm(page, agent)
    .locator('input[name="agentId"]')
    .evaluate((el, id) => ((el as HTMLInputElement).value = id), agentB);
  await rowForm(page, agent)
    .locator("select")
    .selectOption(await userId(email("reviewer")));
  await rowForm(page, agent).locator('button[type="submit"]').click();
  await expect(rowForm(page, agent).getByTestId("action-result")).toHaveText(
    "العملية غير مسموح بها.",
  );

  expect(await reviewerOf(agentB)).toBe(before);
  expect(await deniedCount(manager, "action:setAgentReviewer")).toBe(denied + 1);
});

test("a user who is not a reviewer cannot be set", async ({ page }) => {
  const agent = await agentA1();
  const finance = await userId(email("finance"));
  await signIn(page, email("manager"));
  await page.goto("/agents");
  await hydrated(page, `[data-agent-id="${agent}"] ${FORM} select`);
  await rowForm(page, agent)
    .locator("select")
    .evaluate((el, id) => {
      const option = document.createElement("option");
      option.value = id;
      el.appendChild(option);
      (el as HTMLSelectElement).value = id;
    }, finance);
  await rowForm(page, agent).locator('button[type="submit"]').click();
  await expect(rowForm(page, agent).getByTestId("action-result")).toHaveText(
    "البيانات المدخلة غير صحيحة.",
  );
  expect(await reviewerOf(agent)).toBeNull();
});

for (const role of ["agent", "reviewer", "finance", "owner", "admin"] as const) {
  test(`${role} calling the agent reviewer action directly is refused`, async ({
    browser,
    baseURL,
  }) => {
    const agent = await agentA1();
    const managerContext = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": `10.211.1.${role.length}` },
    });
    const managerPage = await managerContext.newPage();
    await signIn(managerPage, email("manager"));
    await managerPage.goto("/agents");
    const fields = await formFields(managerPage, `[data-agent-id="${agent}"] ${FORM}`);
    await managerContext.close();

    const otherContext = await browser.newContext({
      extraHTTPHeaders: { "x-forwarded-for": `10.211.2.${role.length}` },
    });
    const otherPage = await otherContext.newPage();
    await signIn(otherPage, email(role));
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:setAgentReviewer");
    await postAction(
      otherPage.request,
      "/agents",
      { ...fields, reviewerId: await userId(email("reviewer")) },
      baseURL!,
    );

    expect(await reviewerOf(agent)).toBeNull();
    expect(await deniedCount(uid, "action:setAgentReviewer")).toBe(before + 1);
    await otherContext.close();
  });
}
