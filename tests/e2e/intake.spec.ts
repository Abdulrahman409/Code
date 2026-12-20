import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import {
  assetId,
  email,
  expect,
  freshIp,
  one,
  signIn,
  test,
  type RoleKey,
  clickNav,
} from "../support/e2e";
import { PNG } from "../support/files";

/**
 * Phase 6, step 2: the phone form. Done when (in part): an agent's entry
 * reaches the review queue even when the network drops while they work.
 * The test cuts the network, makes an entry, reloads the page offline, and
 * checks the entry sends itself when the network returns.
 */

test.describe.configure({ mode: "serial" });

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const FENCING = `سور اختبار ${randomUUID().slice(0, 6)}`;

async function openIntake(page: Page) {
  // On a phone the side menu folds behind the menu button.
  await page.getByTestId("menu-open").click();
  await clickNav(page, "intake");
  await expect(page.getByTestId("page-intake")).toBeVisible();
  await expect(page.getByTestId("context-age")).toBeVisible();
}

const entryFor = (page: Page, label: string) =>
  page.locator(`[data-testid="outbox-entry"][data-label="${label}"]`).first();

test("an entry made with no network waits on the phone and sends itself when the network returns", async ({
  page,
  context,
}) => {
  await signIn(page, email("agent"));
  await openIntake(page);
  // Let the service worker take charge of the page, so it opens offline.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect(page.getByTestId("context-age")).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("page-intake")).toBeVisible();
  await expect(page.getByTestId("network-status")).toHaveAttribute("data-online", "false");

  const id = await assetId("A-LND-001");
  await page.getByTestId("intake-asset").selectOption(id);
  await page.getByTestId("intake-field-fencing").fill(FENCING);
  await page.getByTestId("intake-file-PHOTO").setInputFiles({
    name: "site.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(page.getByTestId("intake-picked")).toContainText("site.png");
  await page.getByTestId("intake-save").click();
  await expect(page.getByTestId("intake-notice")).toHaveAttribute("role", "status");
  await expect(entryFor(page, "A-LND-001")).toHaveAttribute("data-status", "waiting");

  // Still there after closing and reopening the page with no network.
  await page.reload();
  await expect(entryFor(page, "A-LND-001")).toHaveAttribute("data-status", "waiting");
  await expect(page.getByTestId("waiting-count")).toBeVisible();

  await context.setOffline(false);
  await expect(entryFor(page, "A-LND-001")).toHaveAttribute("data-status", "sent", {
    timeout: 20_000,
  });

  const row = await one<{ status: string; fencing: string; files: string; subs: string }>(
    `SELECT a."reviewStatus" AS status, l.fencing,
       (SELECT count(*) FROM "Attachment" f JOIN "Submission" s ON s.id = f."submissionId"
          WHERE s."assetId" = a.id AND s."enteredValues"->>'fencing' = $2) AS files,
       (SELECT count(*) FROM "Submission" s
          WHERE s."assetId" = a.id AND s."enteredValues"->>'fencing' = $2) AS subs
     FROM "Asset" a JOIN "LandDetails" l ON l."assetId" = a.id WHERE a.id = $1`,
    [id, FENCING],
  );
  expect(row).toEqual({ status: "PENDING", fencing: FENCING, files: "1", subs: "1" });
});

test("a new asset with a code in use comes back to be fixed, then goes through", async ({
  page,
}) => {
  await signIn(page, email("agent"));
  await openIntake(page);
  await page.getByTestId("mode-new").click();
  await page.getByTestId("intake-owner").selectOption({ index: 1 });
  await page.getByTestId("intake-type").selectOption("LAND");
  await page.getByTestId("intake-field-city").selectOption("riyadh");
  await page.getByTestId("intake-field-code").fill("A-LND-001");
  await page.getByTestId("intake-save").click();
  const entry = entryFor(page, "A-LND-001");
  await expect(entry).toHaveAttribute("data-status", "needsFix", { timeout: 20_000 });
  await expect(entry.getByRole("alert")).toBeVisible();

  const code = `E2E-NEW-${randomUUID().slice(0, 6)}`;
  await entry.getByTestId("outbox-fix").click();
  await expect(page.getByTestId("intake-field-code")).toHaveValue("A-LND-001");
  await page.getByTestId("intake-field-code").fill(code);
  await page.getByTestId("intake-save").click();
  await expect(entryFor(page, code)).toHaveAttribute("data-status", "sent", { timeout: 20_000 });
  await expect(entryFor(page, "A-LND-001")).toHaveCount(0);

  // The next new property starts with the agent's last city (item 13).
  await page.getByTestId("intake-type").selectOption("LAND");
  await expect(page.getByTestId("intake-field-city")).toHaveValue("riyadh");

  const asset = await one<{ status: string; agent: string }>(
    `SELECT a."reviewStatus" AS status, u.email AS agent
     FROM "Asset" a JOIN "user" u ON u."agentId" = a."agentId" WHERE a.code = $1`,
    [code],
  );
  expect(asset).toEqual({ status: "PENDING", agent: email("agent") });
});

test("the asset list holds only the agent's own assets", async ({ page }) => {
  await signIn(page, email("agent"));
  const res = await page.request.get("/api/intake/context");
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { assets: { code: string }[] };
  const codes = body.assets.map((a) => a.code);
  expect(codes).toContain("A-LND-001");
  expect(codes).not.toContain("A-WHS-001");
  expect(codes.some((c) => c.startsWith("B-"))).toBe(false);
});

test("other roles have no field entry page or asset list", async ({ browser, baseURL }) => {
  for (const role of ["reviewer", "finance", "owner", "admin"] as RoleKey[]) {
    const context = await browser.newContext({
      baseURL,
      extraHTTPHeaders: { "x-forwarded-for": freshIp() },
    });
    const page = await context.newPage();
    await signIn(page, email(role));
    await expect(page.getByTestId("nav-intake")).toHaveCount(0);
    await page.goto("/intake");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    expect((await page.request.get("/api/intake/context")).status()).toBe(403);
    await context.close();
  }
});
