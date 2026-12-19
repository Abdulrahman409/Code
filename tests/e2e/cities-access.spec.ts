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
import { PNG } from "../support/files";

/**
 * Item 13 step 3: cities and access. The city on forms and in filters must not
 * open a way around roles or organizations:
 * - Fee values are saved per city only by the administrator, only into their
 *   own organization, and only for a city on the list.
 * - A priority category is accepted only if it has a rate in the asset's city,
 *   on the register form and on the phone form; an unknown city is refused.
 * - City filters offer only cities of records the user may see, and a city in
 *   the address never shows another organization's or another agent's records.
 * - Roles refused a report page are refused with a city in the address too.
 *
 * All test data is invented.
 */

test.describe.configure({ mode: "serial" });

const ID = "e2e-cityacc-jeddah";
const CODE = "A-E2E-CACC-JED";
const RUN = Date.now().toString(36).toUpperCase();
const FEE_CATEGORY = 87;

async function cleanUp() {
  await pool.query(`DELETE FROM "AssetMonth" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "LandDetails" WHERE "assetId" = $1`, [ID]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [ID]);
  await pool.query(`DELETE FROM "FeeParameter" WHERE "priorityCategory" = $1`, [FEE_CATEGORY]);
  const made = await pool.query<{ id: string }>(`SELECT id FROM "Asset" WHERE code LIKE $1`, [
    `X-CACC-${RUN}%`,
  ]);
  for (const { id } of made.rows) {
    await pool.query(`DELETE FROM "LandDetails" WHERE "assetId" = $1`, [id]);
    await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [id]);
  }
}

async function orgId(org: "a" | "b") {
  return (
    await one<{ organizationId: string }>(`SELECT "organizationId" FROM "user" WHERE email = $1`, [
      email("admin", org),
    ])
  ).organizationId;
}

async function pageFor(browser: Browser, baseURL: string, role: RoleKey, org: "a" | "b" = "a") {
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
  await cleanUp();
  const base = await one<{ organizationId: string; ownerId: string }>(
    `SELECT "organizationId", "ownerId" FROM "Asset" WHERE code = 'A-LND-001'`,
  );
  // A Jeddah plot in organization A with no agent assigned.
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, city, "areaSqm",
       "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'LAND', 'jeddah', 9000, 'APPROVED', now())`,
    [ID, base.organizationId, base.ownerId, CODE],
  );
  await pool.query(
    `INSERT INTO "LandDetails" ("assetId", "organizationId", "pricePerSqm") VALUES ($1, $2, 1000)`,
    [ID, base.organizationId],
  );
});
test.afterAll(cleanUp);

// ---------------------------------------------------------------------------
// Fee values per city
// ---------------------------------------------------------------------------

async function feeRows() {
  return (
    await pool.query<{ organizationId: string; city: string; value: string }>(
      `SELECT "organizationId", city, value::float::text AS value FROM "FeeParameter"
        WHERE "priorityCategory" = $1 ORDER BY city`,
      [FEE_CATEGORY],
    )
  ).rows;
}

test("fee values per city: only the administrator, only a listed city, only their organization", async ({
  browser,
  baseURL,
}) => {
  const admin = await pageFor(browser, baseURL!, "admin");
  await admin.goto("/settings");
  const fields = {
    ...(await formFields(admin, '[data-testid="fee-form"]')),
    key: "WHITE_LAND_RATE",
    priorityCategory: String(FEE_CATEGORY),
    value: "4",
    effectiveFrom: "2099-01-01",
    note: "",
  };

  // A city that is not on the list is refused and nothing is saved.
  await postAction(admin.request, "/settings", { ...fields, city: "atlantis" }, baseURL!);
  expect(await feeRows()).toEqual([]);

  // A listed city is saved with that city, in organization A.
  await postAction(admin.request, "/settings", { ...fields, city: "jeddah" }, baseURL!);
  const a = await orgId("a");
  expect(await feeRows()).toEqual([{ organizationId: a, city: "jeddah", value: "4" }]);
  await admin.context().close();

  // Other roles are refused with a city too, and the refusal is logged.
  for (const role of ["manager", "agent", "reviewer", "owner", "finance"] as const) {
    const page = await pageFor(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:saveFeeParameter");
    await postAction(page.request, "/settings", { ...fields, city: "dammam" }, baseURL!);
    expect(await deniedCount(uid, "action:saveFeeParameter")).toBe(before + 1);
    await page.context().close();
  }
  expect(await feeRows()).toHaveLength(1);

  // Organization B's administrator writes only into organization B.
  const other = await pageFor(browser, baseURL!, "admin", "b");
  await postAction(other.request, "/settings", { ...fields, city: "dammam", value: "9" }, baseURL!);
  await other.context().close();
  expect(await feeRows()).toEqual([
    { organizationId: await orgId("b"), city: "dammam", value: "9" },
    { organizationId: a, city: "jeddah", value: "4" },
  ]);
});

// ---------------------------------------------------------------------------
// Priority category per city, on the register form and the phone form
// ---------------------------------------------------------------------------

test("the register refuses a category without a rate in the asset's city, and an unknown city", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL!, "manager");
  await manager.goto("/assets/new");
  await manager.locator('select[name="type"]').selectOption("LAND");
  await manager.locator('select[name="ownerId"]').selectOption({ index: 1 });
  await manager.locator('select[name="city"]').selectOption("riyadh");
  await manager.locator('select[name="priorityCategory"]').selectOption("2");
  const fields = await formFields(manager, '[data-testid="asset-form"]');
  const count = async (code: string) =>
    Number(
      (await one<{ n: string }>(`SELECT count(*) AS n FROM "Asset" WHERE code = $1`, [code])).n,
    );

  // Category 2 has a rate in Riyadh but not in Jeddah.
  const jeddah = `X-CACC-${RUN}-J`;
  await postAction(
    manager.request,
    "/assets/new",
    { ...fields, code: jeddah, city: "jeddah" },
    baseURL!,
  );
  expect(await count(jeddah)).toBe(0);

  const unknown = `X-CACC-${RUN}-U`;
  await postAction(
    manager.request,
    "/assets/new",
    { ...fields, code: unknown, city: "atlantis" },
    baseURL!,
  );
  expect(await count(unknown)).toBe(0);

  // The same form in Riyadh is accepted, so the refusals above were the city.
  const riyadh = `X-CACC-${RUN}-R`;
  await postAction(
    manager.request,
    "/assets/new",
    { ...fields, code: riyadh, city: "riyadh" },
    baseURL!,
  );
  expect(await count(riyadh)).toBe(1);
  await manager.context().close();
});

function intakeBody(entry: object) {
  return {
    entry: JSON.stringify(entry),
    kind: "PHOTO",
    file: { name: "site.png", mimeType: "image/png", buffer: PNG },
  };
}

test("the phone form refuses an unknown city and a category without a rate in the city", async ({
  page,
}) => {
  const { ownerId } = await one<{ ownerId: string }>(
    `SELECT "ownerId" FROM "Asset" WHERE code = 'A-LND-001'`,
  );
  await signIn(page, email("agent"));
  const send = (city: string, code: string) =>
    page.request.post("/api/intake", {
      multipart: intakeBody({
        clientRequestId: randomUUID(),
        assetId: null,
        newAsset: { ownerId, type: "LAND" },
        values: { code, city, priorityCategory: "2" },
      }),
    });

  let res = await send("atlantis", `X-CACC-${RUN}-PU`);
  expect(res.status()).toBe(400);
  expect((await res.json()).fieldErrors).toMatchObject({ city: "city" });

  res = await send("jeddah", `X-CACC-${RUN}-PJ`);
  expect(res.status()).toBe(400);
  expect((await res.json()).fieldErrors).toMatchObject({ priorityCategory: "invalid" });
});

// ---------------------------------------------------------------------------
// City filters across organizations, agents and roles
// ---------------------------------------------------------------------------

test("another organization never sees this organization's cities or records through the filters", async ({
  browser,
  baseURL,
}) => {
  const b = await pageFor(browser, baseURL!, "manager", "b");
  // Organization B has records in Riyadh only, so no city choice is offered at all.
  await b.goto("/assets");
  await expect(b.getByTestId("filter-city")).toHaveCount(0);

  for (const path of [
    "/assets?city=jeddah",
    "/fees?city=jeddah",
    "/net-income?city=jeddah",
    "/classification?city=jeddah",
    "/trends?city=jeddah",
  ]) {
    await b.goto(path);
    await expect(b.getByTestId("access-denied"), path).toHaveCount(0);
    await expect(b.locator("main"), path).not.toContainText(CODE);
  }
  await b.context().close();

  // Organization A's manager does see the Jeddah plot through the same filter.
  const a = await pageFor(browser, baseURL!, "manager");
  await a.goto("/assets");
  await expect(a.locator('[data-testid="filter-city"] option[value="jeddah"]')).toHaveCount(1);
  await a.goto("/fees?city=jeddah");
  await expect(a.locator(`[data-testid="fees-no-rates-plot"][data-code="${CODE}"]`)).toBeVisible();
  await a.context().close();
});

test("an agent's city filter offers only the cities of their own assets", async ({
  browser,
  baseURL,
}) => {
  const agent = await pageFor(browser, baseURL!, "agent");
  await agent.goto("/assets");
  await expect(agent.locator('[data-testid="filter-city"] option[value="jeddah"]')).toHaveCount(0);
  await agent.goto("/assets?city=jeddah");
  await expect(agent.locator(`[data-testid="tree-asset"][data-code="${CODE}"]`)).toHaveCount(0);
  await expect(agent.locator("main")).not.toContainText(CODE);
  await agent.context().close();
});

test("roles refused a report page are refused with a city in the address, and it is logged", async ({
  browser,
  baseURL,
}) => {
  const cases: [RoleKey, string][] = [
    ["agent", "/fees?city=jeddah"],
    ["reviewer", "/fees?city=jeddah"],
    ["admin", "/fees?city=jeddah"],
    ["agent", "/trends?city=jeddah"],
    ["reviewer", "/classification?city=jeddah"],
  ];
  for (const [role, path] of cases) {
    const page = await pageFor(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = Number(
      (
        await one<{ n: string }>(
          `SELECT count(*) AS n FROM "AuditLog" WHERE "userId" = $1 AND action = 'ACCESS_DENIED'`,
          [uid],
        )
      ).n,
    );
    await page.goto(path);
    await expect(page.getByTestId("access-denied"), `${role} ${path}`).toBeVisible();
    await expect(page.locator("main")).not.toContainText(CODE);
    const after = Number(
      (
        await one<{ n: string }>(
          `SELECT count(*) AS n FROM "AuditLog" WHERE "userId" = $1 AND action = 'ACCESS_DENIED'`,
          [uid],
        )
      ).n,
    );
    expect(after, `${role} ${path}`).toBe(before + 1);
    await page.context().close();
  }
});

test("a city that is not on the list is ignored by the filters", async ({ browser, baseURL }) => {
  const page = await pageFor(browser, baseURL!, "manager");
  for (const path of ["/assets", "/fees", "/net-income", "/classification", "/trends"]) {
    const res = await page.goto(`${path}?city=..%2F..%2Fatlantis`);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByTestId("access-denied"), path).toHaveCount(0);
  }
  // Unfiltered, so the Jeddah plot is still listed apart on the fees page.
  await page.goto("/fees?city=atlantis");
  await expect(
    page.locator(`[data-testid="fees-no-rates-plot"][data-code="${CODE}"]`),
  ).toBeVisible();
  await page.context().close();
});
