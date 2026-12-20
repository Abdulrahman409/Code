import type { Page } from "@playwright/test";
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
 * Phase 4: leases and collections on screen. Done when each lease's arrears
 * match a manual calculation on test data.
 *
 * The test lease runs through 2020, so every payment is more than a year
 * overdue on any day this test runs, and the figures below do not depend on
 * today's date. The tenant name is invented.
 */

const UNIT_CODE = "E2E-L-1";
const TENANT = "مستأجر اختبار";
let unitPath = "";

async function makeUnit() {
  const asset = await assetId("A-BLD-001");
  const org = await one<{ organizationId: string }>(
    `SELECT "organizationId" FROM "Asset" WHERE id = $1`,
    [asset],
  );
  const existing = await pool.query<{ id: string }>(
    `SELECT id FROM "Unit" WHERE "assetId" = $1 AND code = $2`,
    [asset, UNIT_CODE],
  );
  if (existing.rows[0]) return `/assets/${asset}/units/${existing.rows[0].id}`;
  const id = `e2e_unit_${Date.now()}`;
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $2, $3, $4, 'SHOP', 'VACANT', now())`,
    [id, org.organizationId, asset, UNIT_CODE],
  );
  return `/assets/${asset}/units/${id}`;
}

async function fillLease(page: Page, fields: Record<string, string>) {
  for (const [name, value] of Object.entries(fields)) {
    const field = page.locator(`[data-testid="lease-form"] [name="${name}"]`);
    if ((await field.evaluate((el) => el.tagName)) === "SELECT") await field.selectOption(value);
    else await field.fill(value);
  }
  await page.getByTestId("lease-save").click();
}

const row = (page: Page, due: string) =>
  page.locator(`[data-testid="payment-row"][data-due="${due}"]`);

async function collect(page: Page, due: string, amount: string, date: string) {
  const form = row(page, due).getByTestId("collection-form");
  await form.locator('[name="amount"]').fill(amount);
  await form.locator('[name="collectionDate"]').fill(date);
  await form.getByTestId("collection-save").click();
}

// The tests build on each other: one lease, then its edit, then the refusals.
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  unitPath = await makeUnit();
});

test("agent records a lease and collections; arrears match the hand calculation", async ({
  page,
}) => {
  await signIn(page, email("agent"));
  // From the assets list, a unit tag opens the unit page.
  await page.goto("/assets");
  await page.locator(`[data-testid="tree-unit"][data-code="${UNIT_CODE}"] a`).click();
  await expect(page.getByTestId("page-unit")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(unitPath);
  await expect(page.getByTestId("leases-section")).toContainText("لا توجد عقود");
  await page.getByTestId("add-lease").click();

  // 40,000 a year, quarterly: 4 payments of 10,000 due 1 Jan, 1 Apr, 1 Jul, 1 Oct 2020.
  await fillLease(page, {
    tenantName: TENANT,
    ejarContractNumber: "E2E-EJAR-1",
    startDate: "2020-01-01",
    endDate: "2020-12-31",
    annualRent: "40000",
    paymentFrequency: "QUARTERLY",
  });
  await expect(page.getByTestId("page-lease")).toBeVisible();
  await expect(page.getByTestId("payment-row")).toHaveCount(4);
  await expect(page.getByTestId("payment-due")).toHaveText(Array(4).fill("10,000.00 ر.س"));
  await expect(page.getByTestId("lease-term-rent")).toHaveText("40,000.00 ر.س");

  // First payment in full; the second in two parts (2,000 + 500).
  await collect(page, "2020-01-01", "10000", "2020-01-03");
  await expect(row(page, "2020-01-01").getByTestId("payment-owed")).toHaveText("0.00 ر.س");
  await collect(page, "2020-04-01", "2000", "2020-04-02");
  await expect(row(page, "2020-04-01").getByTestId("payment-owed")).toHaveText("8,000.00 ر.س");
  await collect(page, "2020-04-01", "500", "2020-05-10");
  await expect(row(page, "2020-04-01").getByTestId("payment-collected")).toHaveText("2,500.00 ر.س");

  // More than what is left is refused.
  await collect(page, "2020-04-01", "7500.01", "2020-05-11");
  await expect(row(page, "2020-04-01").getByRole("alert")).toHaveText(
    "المبلغ يتجاوز المتبقي من هذه الدفعة.",
  );

  // By hand: owed 0 + 7,500 + 10,000 + 10,000 = 27,500, all over a year late.
  await expect(page.getByTestId("ageing-upTo90")).toHaveText("0.00 ر.س");
  await expect(page.getByTestId("ageing-upTo365")).toHaveText("0.00 ر.س");
  await expect(page.getByTestId("ageing-over365")).toHaveText("27,500.00 ر.س");
  await expect(page.getByTestId("ageing-total")).toHaveText("27,500.00 ر.س");
  await expect(page.getByTestId("lease-collected")).toHaveText("12,500.00 ر.س");
  await expect(page.getByTestId("lease-alert")).toHaveText("منتهٍ دون تجديد");

  const db = await one<{ collected: string; date: string }>(
    `SELECT "amountCollected"::text AS collected, to_char("collectionDate", 'YYYY-MM-DD') AS date
     FROM "Payment" p JOIN "Lease" l ON l.id = p."leaseId"
     WHERE l."ejarContractNumber" = 'E2E-EJAR-1' AND p."dueDate" = '2020-04-01'`,
  );
  expect(db).toEqual({ collected: "2500.00", date: "2020-05-10" });

  // The unit shows vacant from the day after the lease ended, worked out from the lease.
  await page.goto(unitPath);
  await expect(page.getByTestId("unit-occupancy")).toContainText("شاغرة");
  await expect(page.getByTestId("unit-occupancy")).toContainText("⁦2021-01-01⁩");
  await expect(page.getByTestId("lease-arrears")).toHaveText("27,500.00 ر.س");

  // The building's change history records the lease, with the tenant's name masked.
  await page.goto(`/assets/${await assetId("A-BLD-001")}/history`);
  await expect(page.locator('[data-testid="change"][data-entity="Lease"]').first()).toBeVisible();
  await expect(page.getByText(TENANT)).toHaveCount(0);
});

test("after a collection only the allowed fields change; overlaps are refused", async ({
  page,
}) => {
  await signIn(page, email("manager"));
  await page.goto(unitPath);
  await page.getByTestId("lease-row").getByRole("link").click();
  await page.getByTestId("drawer").getByTestId("peek-open").click();
  await page.getByTestId("edit-lease").click();
  await expect(page.getByTestId("lease-locked-note")).toBeVisible();
  await expect(page.getByTestId("locked-annualRent")).toContainText("40000");

  // Ending on 15 November: the last period is 1 October to 15 November,
  // 1 month + 15 of November's 30 days = 1.5 months; 40,000 x 1.5 / 12 = 5,000.
  await fillLease(page, { endDate: "2020-11-15" });
  await expect(page.getByTestId("page-lease")).toBeVisible();
  await expect(page.getByTestId("payment-due")).toHaveText([
    "10,000.00 ر.س",
    "10,000.00 ر.س",
    "10,000.00 ر.س",
    "5,000.00 ر.س",
  ]);
  await expect(page.getByTestId("ageing-total")).toHaveText("22,500.00 ر.س");

  const status = await one<{ reviewStatus: string }>(
    `SELECT "reviewStatus" FROM "Asset" WHERE code = 'A-BLD-001'`,
  );
  expect(status.reviewStatus).toBe("DRAFT");

  // A second lease on the same unit that overlaps the first.
  await page.goto(`${unitPath}/leases/new`);
  await fillLease(page, {
    tenantName: "مستأجر آخر",
    startDate: "2020-11-01",
    endDate: "2021-10-31",
    annualRent: "12000",
  });
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "مدة هذا العقد تتداخل مع عقد آخر على الوحدة نفسها." }),
  ).toBeVisible();

  // The tenant name never reaches the audit log.
  const leaked = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "AuditLog" WHERE "before"::text LIKE $1 OR "after"::text LIKE $1`,
    [`%${TENANT}%`],
  );
  expect(leaked.n).toBe(0);
});

test("read-only roles see the lease but cannot change it, even by calling the action", async ({
  page,
  browser,
  baseURL,
}) => {
  await signIn(page, email("manager"));
  await page.goto(unitPath);
  await page.getByTestId("lease-row").getByRole("link").click();
  await page.getByTestId("drawer").getByTestId("peek-open").click();
  await expect(page.getByTestId("page-lease")).toBeVisible();
  const leasePath = new URL(page.url()).pathname;
  await page.goto(`${leasePath}/edit`);
  const leaseFields = await formFields(page, '[data-testid="lease-form"]');
  await page.goto(leasePath);
  const collectFields = await formFields(
    page,
    '[data-testid="payment-row"][data-due="2020-07-01"] [data-testid="collection-form"]',
  );

  const roles: [RoleKey, "a" | "b"][] = [
    ["finance", "a"],
    ["owner", "a"],
    ["reviewer", "a"],
    ["admin", "a"],
    ["manager", "b"],
  ];
  for (const [role, org] of roles) {
    const context = await browser.newContext({
      baseURL,
      locale: "ar-SA",
      extraHTTPHeaders: { "x-forwarded-for": freshIp() },
    });
    const other = await context.newPage();
    await signIn(other, email(role, org));
    await other.goto(leasePath);
    // Finance sees every asset; the owner and the assigned reviewer see this one.
    if (org === "a" && role !== "admin") {
      await expect(other.getByTestId("lease-tenant")).toHaveText(TENANT);
      await expect(other.getByTestId("collection-form")).toHaveCount(0);
      await expect(other.getByTestId("edit-lease")).toHaveCount(0);
    } else {
      await expect(other.getByTestId("page-lease")).toHaveCount(0);
    }
    const uid = await userId(email(role, org));
    const saveDenied = await deniedCount(uid, "action:saveLease");
    const collectDenied = await deniedCount(uid, "action:recordCollection");
    await postAction(
      other.request,
      `${leasePath}/edit`,
      { ...leaseFields, tenantName: "x" },
      baseURL!,
    );
    await postAction(other.request, leasePath, { ...collectFields, amount: "1" }, baseURL!);
    expect(await deniedCount(uid, "action:saveLease")).toBe(saveDenied + 1);
    expect(await deniedCount(uid, "action:recordCollection")).toBe(collectDenied + 1);
    await context.close();
  }

  const after = await one<{ tenantName: string; collected: string }>(
    `SELECT l."tenantName", p."amountCollected"::text AS collected
     FROM "Lease" l JOIN "Payment" p ON p."leaseId" = l.id
     WHERE l."ejarContractNumber" = 'E2E-EJAR-1' AND p."dueDate" = '2020-07-01'`,
  );
  expect(after).toEqual({ tenantName: TENANT, collected: "0.00" });
});

test("an agent cannot open or change a lease on another agent's asset", async ({
  page,
  browser,
  baseURL,
}) => {
  // A-BLD-001 is this agent's; warehouse A-WHS-001 is assigned to another
  // agent. The manager puts a lease on a unit there.
  const warehouse = await assetId("A-WHS-001");
  const org = await one<{ organizationId: string }>(
    `SELECT "organizationId" FROM "Asset" WHERE id = $1`,
    [warehouse],
  );
  const unitId = `e2e_unit_w_${Date.now()}`;
  await pool.query(
    `INSERT INTO "Unit" (id, "organizationId", "assetId", code, type, occupancy, "updatedAt")
     VALUES ($1, $2, $3, 'E2E-W-1', 'SUB_WAREHOUSE', 'VACANT', now())`,
    [unitId, org.organizationId, warehouse],
  );
  await signIn(page, email("manager"));
  await page.goto(`/assets/${warehouse}/units/${unitId}/leases/new`);
  await fillLease(page, {
    tenantName: "مستأجر مستودع",
    startDate: "2021-01-01",
    endDate: "2021-12-31",
    annualRent: "24000",
    paymentFrequency: "ANNUAL",
  });
  await expect(page.getByTestId("page-lease")).toBeVisible();
  const leasePath = new URL(page.url()).pathname;
  // Load the page in full: the form's action fields are only in server-rendered HTML.
  await page.goto(leasePath);
  const collectFields = await formFields(page, '[data-testid="collection-form"]');

  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const agent = await context.newPage();
  await signIn(agent, email("agent"));
  await agent.goto(leasePath);
  await expect(agent.getByTestId("page-lease")).toHaveCount(0);
  const uid = await userId(email("agent"));
  const before = await deniedCount(uid, "action:recordCollection");
  await postAction(agent.request, leasePath, { ...collectFields, amount: "1" }, baseURL!);
  expect(await deniedCount(uid, "action:recordCollection")).toBe(before + 1);
  await context.close();

  const p = await one<{ collected: string }>(
    `SELECT p."amountCollected"::text AS collected FROM "Payment" p
     JOIN "Lease" l ON l.id = p."leaseId" WHERE l."unitId" = $1`,
    [unitId],
  );
  expect(p.collected).toBe("0.00");
});
