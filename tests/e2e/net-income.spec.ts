import type { Browser } from "@playwright/test";
import ExcelJS from "exceljs";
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
 * Net income page (after-pilot item 2 step 3). A made-up approved building
 * gives the hand-checked example of tests/unit/net-income.test.ts:
 *
 *   value 1,000,000.00, bought for 800,000.00
 *   rent collected in the last 12 months: 30,000.00 + 25,000.50 = 55,000.50
 *     (7,000.00 collected 13 months ago is left out)
 *   expenses in the period: 4,000.25 + 1,000.25 = 5,000.50
 *     (900.00 dated exactly 12 months ago is left out)
 *   net income 50,000.00 -> 5.00% on value, 6.25% on cost
 */

const CODE = "A-E2E-NI-1";
const today = `(now() AT TIME ZONE 'Asia/Riyadh')::date`;

async function as(browser: Browser, baseURL: string, role: RoleKey, org: "a" | "b" = "a") {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org));
  return { context, page };
}

async function cleanUp() {
  const asset = await pool.query<{ id: string }>(`SELECT id FROM "Asset" WHERE code = $1`, [CODE]);
  const id = asset.rows[0]?.id;
  if (!id) return;
  await pool.query(`DELETE FROM "Expense" WHERE "assetId" = $1`, [id]);
  await pool.query(
    `DELETE FROM "Payment" WHERE "leaseId" IN (SELECT l.id FROM "Lease" l JOIN "Unit" u ON u.id = l."unitId" WHERE u."assetId" = $1)`,
    [id],
  );
  await pool.query(
    `DELETE FROM "Lease" WHERE "unitId" IN (SELECT id FROM "Unit" WHERE "assetId" = $1)`,
    [id],
  );
  await pool.query(`DELETE FROM "Unit" WHERE "assetId" = $1`, [id]);
  await pool.query(`DELETE FROM "BuildingDetails" WHERE "assetId" = $1`, [id]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [id]);
}

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; owner: string; manager: string }>(
    `SELECT a."organizationId" AS org, a."ownerId" AS owner,
       (SELECT id FROM "user" WHERE email = $1) AS manager
     FROM "Asset" a WHERE a.code = 'A-BLD-001'`,
    [email("manager")],
  );
  const id = "e2e-ni-asset";
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "purchasePrice", "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'BUILDING', 800000, 'APPROVED', now())`,
    [id, ref.org, ref.owner, CODE],
  );
  await pool.query(
    `INSERT INTO "BuildingDetails" ("assetId", "organizationId", "marketValue") VALUES ($1, $2, 1000000)`,
    [id, ref.org],
  );
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ('e2e-ni-unit', $1, $2, 'U1', 'OFFICE', 'OCCUPIED', now())`,
    [ref.org, id],
  );
  await pool.query(
    `INSERT INTO "Lease" (id, "organizationId", "unitId", "tenantName", "startDate", "endDate", "annualRent", "paymentFrequency", "updatedAt")
     VALUES ('e2e-ni-lease', $1, 'e2e-ni-unit', 'مستأجر تجريبي', ${today} - interval '14 months', ${today} + interval '10 months', 120000, 'QUARTERLY', now())`,
    [ref.org],
  );
  const payments: [string, string, string][] = [
    ["e2e-ni-p1", "30000.00", "1 month"],
    ["e2e-ni-p2", "25000.50", "2 months"],
    ["e2e-ni-p3", "7000.00", "13 months"],
  ];
  for (const [pid, amount, ago] of payments) {
    await pool.query(
      `INSERT INTO "Payment" (id, "organizationId", "leaseId", "dueDate", "amountDue", "amountCollected", "collectionDate", "updatedAt")
       VALUES ($1, $2, 'e2e-ni-lease', ${today} - interval '${ago}', $3, $3, ${today} - interval '${ago}', now())`,
      [pid, ref.org, amount],
    );
  }
  const expenses: [string, string, string][] = [
    ["e2e-ni-e1", "4000.25", "10 days"],
    ["e2e-ni-e2", "1000.25", "6 months"],
    ["e2e-ni-e3", "900.00", "12 months"],
  ];
  for (const [eid, amount, ago] of expenses) {
    await pool.query(
      `INSERT INTO "Expense" (id, "organizationId", "assetId", type, date, amount, "createdById", "updatedAt")
       VALUES ($1, $2, $3, 'MAINTENANCE', ${today} - interval '${ago}', $4, $5, now())`,
      [eid, ref.org, id, amount, ref.manager],
    );
  }
});

test.afterAll(cleanUp);

/** "55,000.50 ر.س" -> 5500050 halalas. */
function halalas(text: string) {
  const negative = text.includes("-");
  const digits = text.replace("ر.س", "").replace(/[^\d.]/g, "");
  const value = Math.round(Number(digits) * 100);
  return negative ? -value : value;
}

test("the page matches the hand-checked example", async ({ browser, baseURL }) => {
  for (const role of ["manager", "finance", "owner"] as const) {
    const { context, page } = await as(browser, baseURL!, role);
    await page.goto("/net-income");
    const row = page.locator(`[data-testid="ni-row"][data-code="${CODE}"]`);
    await expect(row).toHaveCount(1);
    expect(halalas(await row.getByTestId("ni-row-collected").innerText())).toBe(5_500_050);
    expect(halalas(await row.getByTestId("ni-row-expenses").innerText())).toBe(500_050);
    expect(halalas(await row.getByTestId("ni-row-net").innerText())).toBe(5_000_000);
    await expect(row.getByTestId("ni-row-yield-value")).toHaveText("5.00%");
    await expect(row.getByTestId("ni-row-yield-cost")).toHaveText("6.25%");
    await context.close();
  }
});

test("the owner sees only their own assets, and the Excel totals match the screen", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await as(browser, baseURL!, "owner");
  await page.goto("/net-income");
  const shown = await page
    .getByTestId("ni-row")
    .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-code")!).sort());
  const own = (
    await pool.query<{ code: string }>(
      `SELECT a.code FROM "Asset" a JOIN "user" u ON u."ownerId" = a."ownerId"
       WHERE u.email = $1 AND a."reviewStatus" = 'APPROVED' ORDER BY a.code`,
      [email("owner")],
    )
  ).rows.map((r) => r.code);
  expect(shown).toEqual([...own].sort());
  expect(shown).toContain(CODE);
  expect(shown.some((c) => c.startsWith("B-"))).toBe(false);

  const screen = {
    collected: halalas(await page.getByTestId("ni-collected").innerText()),
    expenses: halalas(await page.getByTestId("ni-expenses").innerText()),
    net: halalas(await page.getByTestId("ni-net").innerText()),
  };
  const res = await page.request.get("/api/export/net-income");
  expect(res.status()).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await res.body()) as unknown as ExcelJS.Buffer);
  const sheet = book.worksheets[0];
  let total: ExcelJS.Row | null = null;
  sheet.eachRow((r) => {
    if (r.getCell(1).value === "الإجمالي") total = r;
  });
  expect(total).not.toBeNull();
  const cell = (n: number) => Math.round(Number(total!.getCell(n).value) * 100);
  expect({ collected: cell(4), expenses: cell(5), net: cell(6) }).toEqual(screen);
  // The made-up building appears once in the file too.
  let found = 0;
  sheet.eachRow((r) => {
    if (r.getCell(1).value === CODE) found += 1;
  });
  expect(found).toBe(1);
  await context.close();
});

test("agents, reviewers and admins cannot open the page or the file", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["agent", "reviewer", "admin"] as const) {
    const { context, page } = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "page:net-income");
    await page.goto("/net-income");
    await expect(page.getByTestId("page-net-income")).toHaveCount(0);
    expect(await deniedCount(uid, "page:net-income")).toBe(before + 1);
    expect((await page.request.get("/api/export/net-income")).status()).toBe(403);
    await context.close();
  }
});

test("another company does not see this company's assets", async ({ browser, baseURL }) => {
  for (const role of ["manager", "owner"] as const) {
    const { context, page } = await as(browser, baseURL!, role, "b");
    await page.goto("/net-income");
    await expect(page.getByTestId("page-net-income")).toBeVisible();
    const codes = await page
      .getByTestId("ni-row")
      .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-code")!));
    expect(codes.length).toBeGreaterThan(0);
    expect(codes.some((c) => c.startsWith("A-"))).toBe(false);
    await context.close();
  }
});
