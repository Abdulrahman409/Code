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
 * Settings for the manager and the owner (decided 20 December 2026). The
 * manager changes the working rules (case days, maintenance, document types,
 * decline thresholds, scenario settings, classification rules) and only sees
 * fee values, the AI threshold and the company identity. The owner sees the
 * rules in force and changes nothing. Rows made here are dated 2099 or named
 * "e2e-settings-..." and removed afterwards.
 */

test.describe.configure({ mode: "serial" });

const ADMIN_FORMS = ["fee-form", "logo-form", "maintenance-phone-form", "threshold-form"];
const RULE_FORMS = [
  "decline-form",
  "scenario-setting-form",
  "rule-form",
  "case-days-form",
  "approval-limit-form",
  "tenant-tiles-form",
  "doc-type-new",
];

let orgA = "";

async function clean() {
  await pool.query(`DELETE FROM "DeclineThreshold" WHERE "effectiveFrom" >= DATE '2099-01-01'`);
  await pool.query(`DELETE FROM "ScenarioSetting" WHERE "effectiveFrom" >= DATE '2099-01-01'`);
  await pool.query(`DELETE FROM "ClassificationRule" WHERE name LIKE 'e2e-settings-%'`);
  await pool.query(`DELETE FROM "Owner" WHERE id = 'e2e-settings-owner'`);
}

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

test.beforeAll(async () => {
  orgA = (
    await one<{ organizationId: string }>(`SELECT "organizationId" FROM "user" WHERE email = $1`, [
      email("manager"),
    ])
  ).organizationId;
  await clean();
});
test.afterAll(clean);

test("the manager has forms for the working rules and only views the admin's settings", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/settings");
  await expect(page.getByTestId("page-settings")).toBeVisible();
  await expect(page.getByTestId("nav-settings")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("settings-lead")).toBeVisible();
  for (const id of RULE_FORMS) await expect(page.getByTestId(id), id).toHaveCount(1);
  for (const id of ADMIN_FORMS) await expect(page.getByTestId(id), id).toHaveCount(0);
  await expect(page.getByTestId("settings-setup-link")).toHaveCount(0);
  await expect(page.getByTestId("fees-in-force")).toBeVisible();
  await expect(page.getByTestId("brand-view")).toBeVisible();
  await expect(page.getByTestId("threshold-view")).toBeVisible();
});

test("the manager saves a decline threshold, a scenario setting and a classification rule", async ({
  browser,
  baseURL,
}) => {
  const page = await as(browser, baseURL!, "manager");
  await page.goto("/settings");

  await postAction(
    page.request,
    "/settings",
    {
      ...(await formFields(page, '[data-testid="decline-form"]')),
      key: "COLLECTION_RATE_POINTS",
      value: "9",
      effectiveFrom: "2099-01-01",
      note: "",
    },
    baseURL!,
  );
  await postAction(
    page.request,
    "/settings",
    {
      ...(await formFields(page, '[data-testid="scenario-setting-form"]')),
      key: "HORIZON_YEARS",
      value: "6",
      effectiveFrom: "2099-01-01",
      note: "",
    },
    baseURL!,
  );
  await postAction(
    page.request,
    "/settings",
    {
      ...(await formFields(page, '[data-testid="rule-form"]')),
      priority: "990",
      name: "e2e-settings-by-manager",
      check: "ANY",
      status: "VACANT",
      proposedAction: "x",
      effectiveFrom: "2099-01-01",
      active: "on",
    },
    baseURL!,
  );

  const decline = await one<{ value: string }>(
    `SELECT value::text FROM "DeclineThreshold" WHERE "organizationId" = $1 AND "effectiveFrom" = DATE '2099-01-01'`,
    [orgA],
  );
  expect(Number(decline.value)).toBe(9);
  const scenario = await one<{ value: string }>(
    `SELECT value::text FROM "ScenarioSetting" WHERE "organizationId" = $1 AND "effectiveFrom" = DATE '2099-01-01'`,
    [orgA],
  );
  expect(Number(scenario.value)).toBe(6);
  const rule = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "ClassificationRule" WHERE "organizationId" = $1 AND name = 'e2e-settings-by-manager'`,
    [orgA],
  );
  expect(Number(rule.n)).toBe(1);

  // The rule shows in the table for the manager with an edit link.
  await page.reload();
  await expect(
    page
      .getByTestId("rule-row")
      .filter({ hasText: "e2e-settings-by-manager" })
      .getByTestId("rule-edit"),
  ).toHaveCount(1);
});

test("the owner sees the rules in force and has no form to change anything", async ({
  browser,
  baseURL,
}) => {
  // A rule for another owner of the same company stays out of this owner's view.
  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ('e2e-settings-owner', $1, 'مالك آخر للإعدادات', now())`,
    [orgA],
  );
  const other = { id: "e2e-settings-owner" };
  await pool.query(
    `INSERT INTO "ClassificationRule" (id, "organizationId", "ownerId", priority, name, condition, status, "proposedAction", active, "effectiveFrom", "updatedAt")
     VALUES ('e2e-settings-other', $1, $2, 995, 'e2e-settings-other-owner', '{"check":"ANY"}', 'VACANT', 'x', true, DATE '2099-01-01', now())`,
    [orgA, other.id],
  );

  const page = await as(browser, baseURL!, "owner");
  await page.goto("/settings");
  await expect(page.getByTestId("page-settings")).toBeVisible();
  await expect(page.getByTestId("settings-lead")).toBeVisible();
  for (const id of [...RULE_FORMS, ...ADMIN_FORMS]) {
    await expect(page.getByTestId(id), id).toHaveCount(0);
  }
  await expect(page.getByTestId("rule-edit")).toHaveCount(0);
  await expect(page.getByTestId("settings-setup-link")).toHaveCount(0);
  await expect(page.getByTestId("fees-in-force")).toBeVisible();
  await expect(page.getByTestId("brand-view")).toBeVisible();
  await expect(page.getByTestId("case-days-view")).toBeVisible();
  await expect(page.getByTestId("maintenance-view")).toBeVisible();
  // The AI reading threshold is not shown to the owner.
  await expect(page.getByTestId("threshold-view")).toHaveCount(0);
  await expect(
    page.getByTestId("rule-row").filter({ hasText: "e2e-settings-by-manager" }),
  ).toHaveCount(1);
  await expect(
    page.getByTestId("rule-row").filter({ hasText: "e2e-settings-other-owner" }),
  ).toHaveCount(0);

  const manager = await as(browser, baseURL!, "manager");
  await manager.goto("/settings");
  await expect(
    manager.getByTestId("rule-row").filter({ hasText: "e2e-settings-other-owner" }),
  ).toHaveCount(1);
});

test("the owner is refused when calling the actions directly", async ({ browser, baseURL }) => {
  const manager = await as(browser, baseURL!, "manager");
  await manager.goto("/settings");
  const calls: [string, Record<string, string>][] = [
    [
      "saveDeclineThreshold",
      {
        ...(await formFields(manager, '[data-testid="decline-form"]')),
        key: "COLLECTION_RATE_POINTS",
        value: "11",
        effectiveFrom: "2099-02-01",
        note: "",
      },
    ],
    [
      "saveScenarioSetting",
      {
        ...(await formFields(manager, '[data-testid="scenario-setting-form"]')),
        key: "HORIZON_YEARS",
        value: "8",
        effectiveFrom: "2099-02-01",
        note: "",
      },
    ],
    [
      "saveClassificationRule",
      {
        ...(await formFields(manager, '[data-testid="rule-form"]')),
        priority: "991",
        name: "e2e-settings-by-owner",
        check: "ANY",
        status: "VACANT",
        proposedAction: "x",
        effectiveFrom: "2099-01-01",
        active: "on",
      },
    ],
    [
      "updateCaseDays",
      { ...(await formFields(manager, '[data-testid="case-days-form"]')), days: "99" },
    ],
  ];

  const owner = await as(browser, baseURL!, "owner");
  const uid = await userId(email("owner"));
  for (const [name, fields] of calls) {
    const before = await deniedCount(uid, `action:${name}`);
    await postAction(owner.request, "/settings", fields, baseURL!);
    expect(await deniedCount(uid, `action:${name}`), name).toBe(before + 1);
  }
  const n = await one<{ n: string }>(
    `SELECT (SELECT count(*) FROM "DeclineThreshold" WHERE "effectiveFrom" = DATE '2099-02-01')
          + (SELECT count(*) FROM "ScenarioSetting" WHERE "effectiveFrom" = DATE '2099-02-01')
          + (SELECT count(*) FROM "ClassificationRule" WHERE name = 'e2e-settings-by-owner') AS n`,
  );
  expect(Number(n.n)).toBe(0);
});

test("another company's manager cannot change this company's rule", async ({
  browser,
  baseURL,
}) => {
  const { id } = await one<{ id: string }>(
    `SELECT id FROM "ClassificationRule" WHERE name = 'e2e-settings-by-manager'`,
  );
  const managerB = await as(browser, baseURL!, "manager", "b");
  await managerB.goto("/settings");
  await expect(managerB.getByTestId("rule-row").filter({ hasText: "e2e-settings-" })).toHaveCount(
    0,
  );
  await postAction(
    managerB.request,
    "/settings",
    {
      ...(await formFields(managerB, '[data-testid="rule-form"]')),
      ruleId: id,
      priority: "1",
      name: "e2e-settings-taken-over",
      check: "ANY",
      status: "VACANT",
      proposedAction: "x",
      effectiveFrom: "2026-01-01",
      active: "on",
    },
    baseURL!,
  );
  const row = await one<{ name: string; organizationId: string }>(
    `SELECT name, "organizationId" FROM "ClassificationRule" WHERE id = $1`,
    [id],
  );
  expect(row).toEqual({ name: "e2e-settings-by-manager", organizationId: orgA });
  const n = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "ClassificationRule" WHERE name = 'e2e-settings-taken-over'`,
  );
  expect(Number(n.n)).toBe(0);
});
