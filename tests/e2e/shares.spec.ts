import { randomUUID } from "node:crypto";
import type { Browser } from "@playwright/test";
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
 * Co-owned properties, step 1 (decided 19 December 2026). Done when:
 * - the portfolio manager records the deed's shares as parts of a total, the
 *   lead owner always included, and a total the parts do not add up to is
 *   refused with nothing saved;
 * - saving sends the property back to draft and each share is in the audit log;
 * - a co-owner signed in as an owner opens the shared property and sees every
 *   holder's name and share, and loses it again when the shares are removed;
 * - owners, finance and another company's manager cannot change shares, even
 *   by calling the action directly, and an owner from another company cannot
 *   be added as a holder.
 */

test.describe.configure({ mode: "serial" });

const TAG = randomUUID().slice(0, 8);
const CODE = `E2E-SHR-${TAG}`;
const LEAD_NAME = `شريك رئيسي ${TAG}`;
let assetIdValue = "";
let leadId = "";
let coOwnerId = "";

async function pageFor(browser: Browser, baseURL: string | undefined, role: RoleKey, org = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org as "a" | "b"));
  return page;
}

async function shareRows() {
  return (
    await pool.query<{ ownerId: string; parts: number }>(
      `SELECT "ownerId", parts FROM "AssetShare" WHERE "assetId" = $1 ORDER BY parts DESC`,
      [assetIdValue],
    )
  ).rows;
}

async function assetRow() {
  return one<{ shareTotal: number | null; reviewStatus: string }>(
    `SELECT "shareTotal", "reviewStatus" FROM "Asset" WHERE id = $1`,
    [assetIdValue],
  );
}

test.beforeAll(async () => {
  // A new lead owner in company A with a draft warehouse; the seeded owner
  // account (owner.a) becomes the co-owner.
  const org = await one<{ organizationId: string; ownerId: string }>(
    `SELECT "organizationId", "ownerId" FROM "user" WHERE email = $1`,
    [email("owner")],
  );
  coOwnerId = org.ownerId;
  leadId = `e2e-shr-owner-${TAG}`;
  assetIdValue = `e2e-shr-asset-${TAG}`;
  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, $3, now())`,
    [leadId, org.organizationId, LEAD_NAME],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'WAREHOUSE', 'APPROVED', now())`,
    [assetIdValue, org.organizationId, leadId, CODE],
  );
});

test.afterAll(async () => {
  await pool.query(`DELETE FROM "AuditLog" WHERE "entityId" = $1`, [assetIdValue]);
  await pool.query(`DELETE FROM "AssetShare" WHERE "assetId" = $1`, [assetIdValue]);
  // The monthly snapshot may have frozen a row for it while the tests ran.
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [assetIdValue]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [assetIdValue]);
  await pool.query(`DELETE FROM "Owner" WHERE id = $1`, [leadId]);
});

test("the manager records the deed's shares; a wrong total is refused", async ({
  browser,
  baseURL,
}) => {
  const page = await pageFor(browser, baseURL, "manager");
  await page.goto(`/assets/${assetIdValue}`);
  await expect(page.getByTestId("shares-whole")).toContainText(LEAD_NAME);
  await page.getByTestId("edit-shares").click();
  await expect(page.getByTestId("page-asset-shares")).toBeVisible();

  await page.getByTestId("shares-total").fill("8");
  const rows = page.getByTestId("share-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(LEAD_NAME);
  await rows.first().locator('input[name^="parts_"]').fill("5");
  await page.getByTestId("add-share-row").click();
  await rows.nth(1).locator("select").selectOption(coOwnerId);
  await rows.nth(1).locator('input[name^="parts_"]').fill("2");
  await expect(page.getByTestId("shares-sum")).toHaveAttribute("data-match", "no");

  // 5 + 2 is not 8: refused, nothing saved, the form keeps what was typed.
  await page.getByTestId("shares-save").click();
  await expect(page.getByTestId("form-error")).toContainText("مجموع الأجزاء");
  expect(await shareRows()).toEqual([]);
  expect((await assetRow()).shareTotal).toBeNull();
  await expect(page.getByTestId("share-row")).toHaveCount(2);

  await page.getByTestId("share-row").nth(1).locator('input[name^="parts_"]').fill("3");
  await expect(page.getByTestId("shares-sum")).toHaveAttribute("data-match", "yes");
  await expect(page.getByTestId("share-percent").nth(1)).toHaveText(/^37\.5[%٪]$/);
  await page.getByTestId("shares-save").click();
  await expect(page.getByTestId("page-asset")).toBeVisible();

  const shown = page.getByTestId("asset-share-row");
  await expect(shown).toHaveCount(2);
  await expect(shown.first()).toContainText(LEAD_NAME);
  await expect(shown.first()).toContainText("5 من 8");
  await expect(shown.nth(1)).toContainText("3 من 8");
  await expect(page.getByTestId("asset-owner")).toContainText(LEAD_NAME);

  expect(await shareRows()).toEqual([
    { ownerId: leadId, parts: 5 },
    { ownerId: coOwnerId, parts: 3 },
  ]);
  // Any change sends an approved property back to draft.
  expect(await assetRow()).toEqual({ shareTotal: 8, reviewStatus: "DRAFT" });
  const audit = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "AuditLog" WHERE entity = 'AssetShare' AND "entityId" = $1 AND action = 'CREATE'`,
    [assetIdValue],
  );
  expect(Number(audit.n)).toBe(2);

  // The history page lists the shares like any other change.
  await page.goto(`/assets/${assetIdValue}/history`);
  await expect(page.locator('[data-entity="AssetShare"]')).toHaveCount(2);
  await page.context().close();
});

test("a co-owner opens the shared property and sees every holder", async ({ browser, baseURL }) => {
  const page = await pageFor(browser, baseURL, "owner");
  await page.goto(`/assets/${assetIdValue}`);
  await expect(page.getByTestId("page-asset")).toBeVisible();
  await expect(page.getByTestId("asset-owner")).toContainText(LEAD_NAME);
  await expect(page.getByTestId("asset-share-row")).toHaveCount(2);
  await expect(page.getByTestId("asset-share-row").first()).toContainText(LEAD_NAME);
  await expect(page.getByTestId("edit-shares")).toHaveCount(0);

  // The drawer summary shows the same holders.
  await page.goto(`/peek/asset/${assetIdValue}`);
  await expect(page.getByTestId("peek-shares")).toContainText(LEAD_NAME);
  await expect(page.getByTestId("peek-shares")).toContainText("3 من 8");
  const res = await page.request.get(`/api/assets`);
  const body = (await res.json()) as { assets: { id: string }[] };
  expect(body.assets.map((a) => a.id)).toContain(assetIdValue);

  // The history names the lead owner in the share entries (current holders only).
  await page.goto(`/assets/${assetIdValue}/history`);
  const entries = page.locator('[data-entity="AssetShare"]');
  await expect(entries).toHaveCount(2);
  await expect(entries.filter({ hasText: LEAD_NAME })).toHaveCount(1);

  // An owner cannot open the shares form.
  const uid = await userId(email("owner"));
  const before = await deniedCount(uid, "page:assetShares");
  await page.goto(`/assets/${assetIdValue}/shares`);
  await expect(page.getByTestId("access-denied")).toBeVisible();
  expect(await deniedCount(uid, "page:assetShares")).toBe(before + 1);
  await page.context().close();
});

test("the wrong role and another company cannot change the shares", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto(`/assets/${assetIdValue}/shares`);
  const fields = await formFields(manager, '[data-testid="shares-form"]');
  const changed = { ...fields, total: "4", parts_0: "1", parts_1: "3" };

  // Only the portfolio manager records shares; company B cannot see company A's property.
  for (const [role, org] of [
    ["owner", "a"],
    ["finance", "a"],
    ["agent", "a"],
    ["reviewer", "a"],
    ["manager", "b"],
  ] as const) {
    const page = await pageFor(browser, baseURL, role, org);
    const uid = await userId(email(role, org));
    const before = await deniedCount(uid, "action:saveShares");
    await postAction(page.request, `/assets/${assetIdValue}/shares`, changed, baseURL!);
    expect(await deniedCount(uid, "action:saveShares"), `${role} ${org}`).toBe(before + 1);
    if (org === "b") {
      const pageBefore = await deniedCount(uid, "page:assetShares");
      await page.goto(`/assets/${assetIdValue}/shares`);
      await expect(page.getByTestId("access-denied")).toBeVisible();
      expect(await deniedCount(uid, "page:assetShares")).toBe(pageBefore + 1);
    }
    await page.context().close();
  }
  expect(await shareRows()).toEqual([
    { ownerId: leadId, parts: 5 },
    { ownerId: coOwnerId, parts: 3 },
  ]);

  // Company A's manager cannot add company B's owner as a holder.
  const ownerB = (
    await one<{ ownerId: string }>(`SELECT "ownerId" FROM "user" WHERE email = $1`, [
      email("owner", "b"),
    ])
  ).ownerId;
  await postAction(
    manager.request,
    `/assets/${assetIdValue}/shares`,
    { ...fields, owner_1: ownerB, parts_1: "3" },
    baseURL!,
  );
  expect(await shareRows()).toEqual([
    { ownerId: leadId, parts: 5 },
    { ownerId: coOwnerId, parts: 3 },
  ]);
  await manager.context().close();
});

test("removing the shares gives the lead owner the whole property again", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto(`/assets/${assetIdValue}/shares`);
  await manager.getByTestId("shares-total").fill("");
  await manager.getByTestId("shares-save").click();
  await expect(manager.getByTestId("page-asset")).toBeVisible();
  await expect(manager.getByTestId("shares-whole")).toContainText(LEAD_NAME);
  expect(await shareRows()).toEqual([]);
  expect((await assetRow()).shareTotal).toBeNull();
  await manager.context().close();

  // The co-owner no longer sees it.
  const owner = await pageFor(browser, baseURL, "owner");
  await owner.goto(`/assets/${assetIdValue}`);
  await expect(owner.getByTestId("access-denied")).toBeVisible();
  await owner.context().close();
});
