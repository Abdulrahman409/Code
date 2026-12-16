import type { Browser, Page } from "@playwright/test";
import {
  deniedCount,
  email,
  expect,
  freshIp,
  pool,
  signIn,
  test,
  userId,
  type RoleKey,
} from "../support/e2e";

/**
 * The portfolio overview: the owner page's approved assets as a map, a
 * collection chart and property cards. Same access and same figures as the
 * owner page; each organization and each owner sees only their own assets.
 * The map tiles in this test run are a stand-in file, so pins are read from
 * the map's list of codes, not from the drawn map.
 *
 * Other tests move the demo land and building through review, so this file
 * approves them for its own run and puts their earlier status back afterwards.
 */

const DEMO = ["A-LND-001", "A-BLD-001"];
let saved: { code: string; reviewStatus: string }[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  saved = (
    await pool.query<{ code: string; reviewStatus: string }>(
      `SELECT code, "reviewStatus" FROM "Asset" WHERE code = ANY($1)`,
      [DEMO],
    )
  ).rows;
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE code = ANY($1)`, [DEMO]);
});

test.afterAll(async () => {
  for (const s of saved) {
    await pool.query(`UPDATE "Asset" SET "reviewStatus" = $2 WHERE code = $1`, [
      s.code,
      s.reviewStatus,
    ]);
  }
});

async function as(browser: Browser, baseURL: string, role: RoleKey, org: "a" | "b" = "a") {
  const ctx = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await ctx.newPage();
  await signIn(page, email(role, org));
  return page;
}

async function cardCodes(page: Page) {
  return page
    .locator('[data-testid="property-card"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-code")!).sort());
}

async function approvedCodes(org: "A" | "B") {
  const { rows } = await pool.query<{ code: string }>(
    `SELECT code FROM "Asset" WHERE code LIKE $1 AND "reviewStatus" = 'APPROVED' ORDER BY code`,
    [`${org}-%`],
  );
  return rows.map((r) => r.code).sort();
}

test("the manager sees every approved asset as a card, and the located ones as pins", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/overview");
  await expect(page.getByTestId("page-overview")).toBeVisible();

  const codes = await approvedCodes("A");
  expect(codes).toEqual(expect.arrayContaining(["A-LND-001", "A-BLD-001"]));
  expect(await cardCodes(page)).toEqual(codes);

  const pins = (await page.getByTestId("portfolio-map").getAttribute("data-pins"))!.split(" ");
  expect(pins).toEqual(expect.arrayContaining(["A-LND-001", "A-BLD-001"]));
  expect(pins.every((c) => c.startsWith("A-"))).toBe(true);

  // Twelve months, the last one this month.
  const months = page.locator('[data-testid="collection-chart"] > li');
  await expect(months).toHaveCount(12);
  await expect(months.last()).toHaveAttribute(
    "data-month",
    await page.evaluate(() => {
      const d = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Riyadh",
        year: "numeric",
        month: "2-digit",
      });
      return d.format(new Date()).slice(0, 7);
    }),
  );
  await page.context().close();
});

test("a card shows the asset's latest photo, or the type picture when it has none", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/overview");
  for (const code of ["A-LND-001", "A-BLD-001"]) {
    const { rows } = await pool.query<{ id: string }>(
      `SELECT p.id FROM "Attachment" p JOIN "Asset" a ON a.id = p."assetId"
       WHERE a.code = $1 AND p.kind = 'PHOTO' ORDER BY p."uploadedAt" DESC LIMIT 1`,
      [code],
    );
    const img = page.locator(`[data-testid="property-card"][data-code="${code}"] img`);
    if (rows[0]) await expect(img).toHaveAttribute("src", `/api/attachments/${rows[0].id}`);
    else await expect(img).toHaveCount(0);
  }
  await page.context().close();
});

test("the overview shows the same figures as the owner page", async ({ browser, baseURL }) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/dashboard");
  const count = await page.getByTestId("approved-count").textContent();
  const value = await page.getByTestId("market-value").textContent();
  await page.goto("/overview");
  await expect(page.getByTestId("property-count")).toHaveText(count!);
  await expect(page.getByTestId("market-value")).toHaveText(value!);
  await page.context().close();
});

test("each organization and each owner sees only their own assets", async ({
  browser,
  baseURL,
}) => {
  const owner = await as(browser, baseURL!, "owner");
  await owner.goto("/overview");
  await expect(owner.getByTestId("page-overview")).toBeVisible();
  const ownCodes = await cardCodes(owner);
  expect(ownCodes.length).toBeGreaterThan(0);
  expect(ownCodes.every((c) => c.startsWith("A-"))).toBe(true);
  await owner.context().close();

  const b = await as(browser, baseURL!, "manager", "b");
  await b.goto("/overview");
  expect(await cardCodes(b)).toEqual(await approvedCodes("B"));
  const pins = (await b.getByTestId("portfolio-map").getAttribute("data-pins")) ?? "";
  expect(pins).not.toContain("A-");
  await b.context().close();
});

test("roles without the overview are refused and the refusal is logged", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["agent", "reviewer", "finance", "admin"] as const) {
    const page = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "page:overview");
    await page.goto("/overview");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    await expect(page.getByTestId("property-card")).toHaveCount(0);
    expect(await deniedCount(uid, "page:overview")).toBe(before + 1);
    await page.context().close();
  }
});
