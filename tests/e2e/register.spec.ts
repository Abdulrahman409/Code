import type { Page } from "@playwright/test";
import {
  assetId,
  deniedCount,
  email,
  expect,
  formFields,
  one,
  postAction,
  signIn,
  test,
  userId,
} from "../support/e2e";

/**
 * Phase 2 acceptance (FR-01, FR-02): a plot, a warehouse and a building with
 * its units are created and shown in one tree: owner, asset, unit.
 */

const RUN = Date.now().toString(36).slice(-5).toUpperCase();
const code = (kind: string) => `T${RUN}-${kind}`;

async function createAsset(
  page: Page,
  type: "LAND" | "WAREHOUSE" | "BUILDING" | "REST_HOUSE",
  fields: Record<string, string>,
) {
  await page.goto("/assets/new");
  await page.locator('select[name="type"]').selectOption(type);
  await page.locator('select[name="ownerId"]').selectOption({ index: 1 });
  await page.locator('select[name="city"]').selectOption(fields.city ?? "riyadh");
  for (const [name, value] of Object.entries(fields)) {
    const el = page.locator(`[name="${name}"]`);
    if ((await el.evaluate((e) => e.tagName)) === "SELECT") await el.selectOption(value);
    else await el.fill(value);
  }
  await page.getByTestId("asset-save").click();
  await page.waitForURL(/\/assets\/[a-z0-9]+$/);
  await expect(page.getByTestId("page-asset")).toBeVisible();
}

async function addUnit(
  page: Page,
  unitCode: string,
  type: string,
  occupancy: "OCCUPIED" | "VACANT",
) {
  await page.getByTestId("add-unit").click();
  await page.locator('input[name="code"]').fill(unitCode);
  await page.locator('select[name="type"]').selectOption(type);
  await page.locator('input[name="areaSqm"]').fill("120.50");
  await page.locator('select[name="occupancy"]').selectOption(occupancy);
  if (occupancy === "VACANT")
    await page.locator('input[name="vacancyStartDate"]').fill("2026-06-01");
  await page.getByTestId("unit-save").click();
  await page.waitForURL(/\/assets\/[a-z0-9]+$/);
  await expect(page.locator(`[data-testid="unit-row"][data-code="${unitCode}"]`)).toBeVisible();
}

test("Phase 2 done-when: a plot, a warehouse and a building with units appear in one tree", async ({
  page,
}) => {
  await signIn(page, email("manager"));

  await createAsset(page, "LAND", {
    code: code("LND"),
    deedNumber: `DEED-${RUN}`,
    district: "الملقا",
    areaSqm: "5400",
    insideUrbanBoundary: "yes",
    priorityCategory: "2",
    estimatedValue: "8100000.00",
  });
  await expect(page.getByTestId("deed-number")).toHaveText(`DEED-${RUN}`);
  await expect(page.getByTestId("urban-boundary")).toHaveText("نعم");
  await expect(page.getByTestId("units-section")).toHaveCount(0);

  await createAsset(page, "WAREHOUSE", {
    code: code("WHS"),
    numberOfUnits: "2",
    leasableAreaSqm: "1800",
  });
  await addUnit(page, "W1", "SUB_WAREHOUSE", "OCCUPIED");
  await addUnit(page, "W2", "SUB_WAREHOUSE", "VACANT");

  await createAsset(page, "BUILDING", {
    code: code("BLD"),
    floors: "5",
    unitsCount: "2",
    yearBuilt: "2015",
    hvacSystem: "مركزي",
    lifts: "2",
    fireSystems: "إنذار ورشاشات",
  });
  await expect(page.getByTestId("hvac")).toHaveText("مركزي");
  await addUnit(page, "101", "APARTMENT", "OCCUPIED");
  await addUnit(page, "S1", "SHOP", "VACANT");

  // New records start as draft (they count in reports only after approval, Phase 5).
  await expect(page.getByTestId("review-status")).toHaveText("مسودة");

  await page.goto("/assets");
  const ownerNode = page
    .getByTestId("tree-owner")
    .filter({ has: page.locator(`[data-code="${code("LND")}"]`) });
  await expect(ownerNode).toHaveCount(1);
  for (const kind of ["LND", "WHS", "BLD"]) {
    await expect(
      ownerNode.locator(`[data-testid="tree-asset"][data-code="${code(kind)}"]`),
    ).toBeVisible();
  }
  const warehouse = ownerNode.locator(`[data-testid="tree-asset"][data-code="${code("WHS")}"]`);
  await expect(warehouse.getByTestId("tree-unit")).toHaveCount(2);
  const building = ownerNode.locator(`[data-testid="tree-asset"][data-code="${code("BLD")}"]`);
  await expect(building.locator('[data-testid="tree-unit"]')).toHaveText([/^101/, /^S1/]);
  await expect(
    ownerNode.locator(
      `[data-testid="tree-asset"][data-code="${code("LND")}"] [data-testid="tree-unit"]`,
    ),
  ).toHaveCount(0);
});

test("FR-02: choosing land shows deed and urban boundary fields and hides unit fields", async ({
  page,
}) => {
  await signIn(page, email("manager"));
  await page.goto("/assets/new");

  await page.locator('select[name="type"]').selectOption("LAND");
  await expect(page.locator('input[name="deedNumber"]')).toBeVisible();
  await expect(page.locator('select[name="insideUrbanBoundary"]')).toBeVisible();
  await expect(page.locator('[name="numberOfUnits"], [name="unitsCount"]')).toHaveCount(0);

  await page.locator('select[name="type"]').selectOption("BUILDING");
  await expect(page.locator('[name="unitsCount"]')).toBeVisible();
  await expect(page.locator('[name="hvacSystem"]')).toBeVisible();
  await expect(page.locator('select[name="insideUrbanBoundary"]')).toHaveCount(0);

  await page.locator('select[name="type"]').selectOption("WAREHOUSE");
  await expect(page.locator('[name="numberOfUnits"]')).toBeVisible();
  await expect(page.locator('[name="hvacSystem"]')).toHaveCount(0);
});

test("invalid input is refused with field messages and keeps what was typed", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto("/assets/new");
  await page.locator('select[name="type"]').selectOption("LAND");
  await page.locator('select[name="ownerId"]').selectOption({ index: 1 });
  await page.locator('input[name="code"]').fill("A-LND-001"); // already used in the seed
  await page.locator('input[name="estimatedValue"]').fill("12.345");
  await page.locator('input[name="latitude"]').fill("24.7");
  await page.getByTestId("asset-save").click();
  await expect(page.getByText("أدخل مبلغًا بخانتين عشريتين على الأكثر.")).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "اختر المدينة من القائمة." }),
  ).toBeVisible();
  await expect(page.locator('input[name="estimatedValue"]')).toHaveValue("12.345");

  // The coordinates are checked together once the other fields are valid.
  await page.locator('select[name="city"]').selectOption("jeddah");
  await page.locator('input[name="estimatedValue"]').fill("12.34");
  await page.getByTestId("asset-save").click();
  await expect(page.getByText("أدخل خط العرض وخط الطول معًا.")).toBeVisible();

  await page.locator('input[name="latitude"]').fill("");
  await page.getByTestId("asset-save").click();
  await expect(page.getByText("هذا الرمز مستخدم من قبل.")).toBeVisible();
});

test("the assigned agent can edit their asset; editing returns it to draft", async ({ page }) => {
  await signIn(page, email("agent"));
  const id = await assetId("A-BLD-001");
  await page.goto(`/assets/${id}/edit`);
  await page.locator('select[name="technicalCondition"]').selectOption("FAIR");
  await page.getByTestId("asset-save").click();
  await page.waitForURL(`**/assets/${id}`);
  await expect(page.getByTestId("review-status")).toHaveText("مسودة");
  const row = await one<{ reviewStatus: string; technicalCondition: string }>(
    `SELECT "reviewStatus", "technicalCondition" FROM "Asset" WHERE id = $1`,
    [id],
  );
  expect(row).toEqual({ reviewStatus: "DRAFT", technicalCondition: "FAIR" });
  await expect(page.getByTestId("technical-condition")).toHaveText("متوسطة");
});

test("a property's optional name shows on its page and in the tree, and can be cleared", async ({
  page,
}) => {
  await signIn(page, email("manager"));
  // Too long: refused with a field message, nothing saved.
  await page.goto("/assets/new");
  await page.locator('select[name="type"]').selectOption("WAREHOUSE");
  await page.locator('select[name="ownerId"]').selectOption({ index: 1 });
  await page.locator('select[name="city"]').selectOption("riyadh");
  await page.locator('input[name="code"]').fill(code("NAME"));
  await page.locator('input[name="name"]').fill("م".repeat(121));
  await page.getByTestId("asset-save").click();
  await expect(page.getByTestId("page-asset")).toHaveCount(0);
  await expect(page.locator('input[name="name"]')).toHaveAttribute("aria-invalid", "true");

  await page.locator('input[name="name"]').fill("مستودعات اختبار الاسم");
  await page.getByTestId("asset-save").click();
  // "/assets/new" also looks like an asset address: wait for the asset page itself.
  await expect(page.getByTestId("page-asset")).toBeVisible();
  const id = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByTestId("asset-name")).toHaveText("مستودعات اختبار الاسم");
  await expect(page.getByTestId("page-asset")).toContainText(code("NAME"));
  await page.goto("/assets");
  await expect(
    page
      .locator(`[data-testid="tree-asset"][data-code="${code("NAME")}"]`)
      .getByTestId("tree-asset-name"),
  ).toHaveText("مستودعات اختبار الاسم");

  // Optional: clearing it leaves the code as the page title.
  await page.goto(`/assets/${id}/edit`);
  await page.locator('input[name="name"]').fill("");
  await page.getByTestId("asset-save").click();
  await page.waitForURL(new RegExp(`/assets/${id}$`));
  await expect(page.getByTestId("asset-name")).toHaveCount(0);
  await expect(page.locator("h1")).toHaveText(code("NAME"));
  const row = await one<{ name: string | null }>(`SELECT name FROM "Asset" WHERE id = $1`, [id]);
  expect(row.name).toBeNull();
});

test("a portfolio manager adds an owner", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto("/assets");
  await page.getByTestId("new-owner").click();
  await page.locator('input[name="name"]').fill(`مالك ${RUN}`);
  // Owner type is a fixed list (decided 15 December 2026).
  await expect(page.locator('select[name="type"] option')).toHaveText([
    "غير محدد",
    "فرد",
    "شركة",
    "جهة حكومية",
  ]);
  await page.locator('select[name="type"]').selectOption("GOVERNMENT");
  await page.getByTestId("owner-save").click();
  await page.waitForURL(/\/assets$/);
  await expect(page.locator(`[data-testid="tree-owner"][data-name="مالك ${RUN}"]`)).toBeVisible();
  const row = await one<{ type: string }>(`SELECT type FROM "Owner" WHERE name = $1`, [
    `مالك ${RUN}`,
  ]);
  expect(row.type).toBe("GOVERNMENT");
});

test("an owner type outside the list is refused", async ({ browser, page, baseURL }) => {
  const fields = await captureForm(browser, "/owners/new", '[data-testid="owner-form"]');
  await signIn(page, email("manager"));
  const name = `مالك ${RUN} خطأ`;
  await postAction(page.request, "/owners/new", { ...fields, name, type: "وقف" }, baseURL!);
  expect(await countWhere(`"Owner" WHERE name = $1`, [name])).toBe(0);
});

// ---------------------------------------------------------------------------
// Wrong role and other organization, called directly
// ---------------------------------------------------------------------------

/** Captures a form as the portfolio manager of organization A. */
async function captureForm(
  browser: import("@playwright/test").Browser,
  path: string,
  selector: string,
  prepare?: (p: Page) => Promise<void>,
) {
  const ctx = await browser.newContext({
    extraHTTPHeaders: {
      "x-forwarded-for": `10.210.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
    },
  });
  const page = await ctx.newPage();
  await signIn(page, email("manager"));
  await page.goto(path);
  if (prepare) await prepare(page);
  const fields = await formFields(page, selector);
  await ctx.close();
  return fields;
}

async function countWhere(sql: string, params: unknown[]) {
  return Number((await one<{ n: string }>(`SELECT count(*) AS n FROM ${sql}`, params)).n);
}

for (const role of ["reviewer", "finance", "owner", "admin"] as const) {
  test(`${role} cannot create an asset or an owner by calling the actions directly`, async ({
    browser,
    page,
    baseURL,
  }) => {
    const assetFields = await captureForm(
      browser,
      "/assets/new",
      '[data-testid="asset-form"]',
      async (p) => {
        await p.locator('select[name="type"]').selectOption("LAND");
        await p.locator('select[name="ownerId"]').selectOption({ index: 1 });
        await p.locator('select[name="city"]').selectOption("riyadh");
      },
    );
    const ownerFields = await captureForm(browser, "/owners/new", '[data-testid="owner-form"]');

    await signIn(page, email(role));
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "action:createAsset");
    const sneaky = `X${RUN}-${role}`;
    await postAction(page.request, "/assets/new", { ...assetFields, code: sneaky }, baseURL!);
    await postAction(page.request, "/owners/new", { ...ownerFields, name: sneaky }, baseURL!);

    expect(await countWhere(`"Asset" WHERE code = $1`, [sneaky])).toBe(0);
    expect(await countWhere(`"Owner" WHERE name = $1`, [sneaky])).toBe(0);
    expect(await deniedCount(uid, "action:createAsset")).toBe(before + 1);
  });
}

// Decided rule (14 December 2026): agents may create assets. The asset is
// assigned to the agent who created it; only the portfolio manager assigns.

test("an agent creates an asset; it is assigned to them and starts as draft", async ({ page }) => {
  await signIn(page, email("agent"));
  await page.goto("/assets");
  await page.getByTestId("new-asset").click();
  await expect(page.locator('[name="agentId"], [name="reviewerId"]')).toHaveCount(0);
  await page.locator('select[name="type"]').selectOption("WAREHOUSE");
  await page.locator('select[name="ownerId"]').selectOption({ index: 1 });
  await page.locator('select[name="city"]').selectOption("riyadh");
  await page.locator('input[name="code"]').fill(code("AGT"));
  await page.getByTestId("asset-save").click();
  await page.waitForURL(/\/assets\/[a-z0-9]+$/);
  await expect(page.getByTestId("review-status")).toHaveText("مسودة");

  const row = await one<{ agentName: string; reviewerId: string | null; reviewStatus: string }>(
    `SELECT g.name AS "agentName", a."reviewerId", a."reviewStatus"
       FROM "Asset" a JOIN "Agent" g ON g.id = a."agentId" WHERE a.code = $1`,
    [code("AGT")],
  );
  expect(row).toEqual({ agentName: "وكيل A1", reviewerId: null, reviewStatus: "DRAFT" });

  await page.goto("/assets");
  await expect(
    page.locator(`[data-testid="tree-asset"][data-code="${code("AGT")}"]`),
  ).toBeVisible();
});

test("an agent cannot assign an asset to someone else or create an owner", async ({
  browser,
  page,
  baseURL,
}) => {
  const other = (await one<{ id: string }>(`SELECT id FROM "Agent" WHERE name = 'وكيل A2'`)).id;
  const reviewer = await userId(email("reviewer"));
  const assetFields = await captureForm(
    browser,
    "/assets/new",
    '[data-testid="asset-form"]',
    async (p) => {
      await p.locator('select[name="type"]').selectOption("LAND");
      await p.locator('select[name="ownerId"]').selectOption({ index: 1 });
      await p.locator('select[name="city"]').selectOption("riyadh");
    },
  );
  const ownerFields = await captureForm(browser, "/owners/new", '[data-testid="owner-form"]');

  await signIn(page, email("agent"));
  const sneaky = `X${RUN}-AGT`;
  await postAction(
    page.request,
    "/assets/new",
    { ...assetFields, code: sneaky, agentId: other, reviewerId: reviewer },
    baseURL!,
  );
  // Created, but the agent and reviewer sent in the request were ignored.
  const row = await one<{ agentName: string; reviewerId: string | null }>(
    `SELECT g.name AS "agentName", a."reviewerId" FROM "Asset" a JOIN "Agent" g ON g.id = a."agentId" WHERE a.code = $1`,
    [sneaky],
  );
  expect(row).toEqual({ agentName: "وكيل A1", reviewerId: null });

  const uid = await userId(email("agent"));
  const before = await deniedCount(uid, "action:createOwner");
  await postAction(page.request, "/owners/new", { ...ownerFields, name: sneaky }, baseURL!);
  expect(await countWhere(`"Owner" WHERE name = $1`, [sneaky])).toBe(0);
  expect(await deniedCount(uid, "action:createOwner")).toBe(before + 1);

  // Another organization's owner is refused.
  const ownerB = (
    await one<{ id: string }>(`SELECT id FROM "Owner" WHERE name LIKE '%B للاستثمار%'`)
  ).id;
  await postAction(
    page.request,
    "/assets/new",
    { ...assetFields, code: `${sneaky}B`, ownerId: ownerB },
    baseURL!,
  );
  expect(await countWhere(`"Asset" WHERE code = $1`, [`${sneaky}B`])).toBe(0);
});

test("a portfolio manager cannot create an asset under another organization's owner", async ({
  page,
  baseURL,
}) => {
  await signIn(page, email("manager"));
  await page.goto("/assets/new");
  await page.locator('select[name="type"]').selectOption("LAND");
  await page.locator('select[name="ownerId"]').selectOption({ index: 1 });
  await page.locator('select[name="city"]').selectOption("riyadh");
  const fields = await formFields(page, '[data-testid="asset-form"]');
  const ownerB = (
    await one<{ id: string }>(`SELECT o.id FROM "Owner" o WHERE o.name LIKE '%B للاستثمار%'`)
  ).id;
  const sneaky = `X${RUN}-OWNB`;
  await postAction(
    page.request,
    "/assets/new",
    { ...fields, code: sneaky, ownerId: ownerB },
    baseURL!,
  );
  expect(await countWhere(`"Asset" WHERE code = $1`, [sneaky])).toBe(0);
});

test("editing another organization's asset or adding a unit to it is refused", async ({
  page,
  baseURL,
}) => {
  await signIn(page, email("manager"));
  const own = await assetId("A-BLD-001");
  const other = await assetId("B-BLD-001");

  await page.goto(`/assets/${own}/edit`);
  const editFields = await formFields(page, '[data-testid="asset-form"]');
  await postAction(
    page.request,
    `/assets/${own}/edit`,
    { ...editFields, assetId: other, technicalCondition: "POOR" },
    baseURL!,
  );

  await page.goto(`/assets/${own}/units/new`);
  const unitFields = await formFields(page, '[data-testid="unit-form"]');
  await postAction(
    page.request,
    `/assets/${own}/units/new`,
    { ...unitFields, assetId: other, code: `X${RUN}` },
    baseURL!,
  );

  const b = await one<{ technicalCondition: string | null; reviewStatus: string }>(
    `SELECT "technicalCondition", "reviewStatus" FROM "Asset" WHERE id = $1`,
    [other],
  );
  expect(b).toEqual({ technicalCondition: null, reviewStatus: "APPROVED" });
  expect(await countWhere(`"Unit" WHERE "assetId" = $1 AND code = $2`, [other, `X${RUN}`])).toBe(0);
});

test("an agent cannot edit or add units to an asset not assigned to them", async ({
  page,
  baseURL,
}) => {
  // The warehouse in organization A is assigned to the second agent, not agent.a.
  const warehouse = await assetId("A-WHS-001");
  await signIn(page, email("agent"));
  await page.goto(`/assets/${warehouse}/edit`);
  await expect(page.getByTestId("access-denied")).toBeVisible();

  const own = await assetId("A-BLD-001");
  await page.goto(`/assets/${own}/units/new`);
  const unitFields = await formFields(page, '[data-testid="unit-form"]');
  await postAction(
    page.request,
    `/assets/${own}/units/new`,
    { ...unitFields, assetId: warehouse, code: `Y${RUN}` },
    baseURL!,
  );
  expect(
    await countWhere(`"Unit" WHERE "assetId" = $1 AND code = $2`, [warehouse, `Y${RUN}`]),
  ).toBe(0);
});

test("finance and owner can read the register but not open the forms", async ({ page }) => {
  for (const role of ["finance", "owner"] as const) {
    await page.context().clearCookies();
    await signIn(page, email(role));
    const id = await assetId("A-BLD-001");
    await page.goto(`/assets/${id}`);
    await expect(page.getByTestId("page-asset")).toBeVisible();
    await expect(page.getByTestId("edit-asset")).toHaveCount(0);
    for (const path of [
      "/assets/new",
      `/assets/${id}/edit`,
      `/assets/${id}/units/new`,
      "/owners/new",
    ]) {
      await page.goto(path);
      await expect(
        page.getByTestId("access-denied"),
        `${role} must be blocked from ${path}`,
      ).toBeVisible();
    }
  }
});

test("a rest house is let as a whole through its one built-in unit (decided 16 Dec 2026)", async ({
  page,
  baseURL,
}) => {
  await signIn(page, email("manager"));
  const rest = code("RH");
  await createAsset(page, "REST_HOUSE", { code: rest, marketValue: "3500000" });
  const id = page.url().split("/").pop()!;

  // One unit, made with the asset, for the whole property; no "add unit".
  const rows = page.getByTestId("unit-row");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("العقار كاملاً");
  await expect(page.getByTestId("add-unit")).toHaveCount(0);
  await page.goto(`/assets/${id}/units/new`);
  await expect(page.getByTestId("unit-form")).toHaveCount(0);

  // A second unit sent straight to the action is refused.
  const building = await assetId("A-BLD-001");
  await page.goto(`/assets/${building}/units/new`);
  const unitFields = await formFields(page, '[data-testid="unit-form"]');
  await postAction(
    page.request,
    `/assets/${building}/units/new`,
    { ...unitFields, assetId: id, code: "2", type: "APARTMENT" },
    baseURL!,
  );
  expect(await countWhere(`"Unit" WHERE "assetId" = $1`, [id])).toBe(1);

  // The built-in unit keeps its code and type; occupancy can change, and it takes leases.
  await page.goto(`/assets/${id}`);
  await page.getByTestId("unit-link").click();
  await expect(page.getByTestId("add-lease")).toBeVisible();
  await page.goto(`/assets/${id}`);
  await rows.first().getByRole("link", { name: "تعديل" }).click();
  await expect(page.getByTestId("whole-property-note")).toBeVisible();
  await page.locator('select[name="occupancy"]').selectOption("OCCUPIED");
  await page.getByTestId("unit-save").click();
  await page.waitForURL(/\/assets\/[a-z0-9]+$/);
  const unit = await one<{ code: string; type: string; occupancy: string }>(
    `SELECT code, type, occupancy FROM "Unit" WHERE "assetId" = $1`,
    [id],
  );
  expect(unit).toEqual({ code: "1", type: "WHOLE_PROPERTY", occupancy: "OCCUPIED" });
  const value = await one<{ marketValue: string }>(
    `SELECT "marketValue"::text AS "marketValue" FROM "RestHouseDetails" WHERE "assetId" = $1`,
    [id],
  );
  expect(value.marketValue).toBe("3500000.00");

  // A building's unit cannot be turned into a whole-property unit.
  const buildingUnit = await one<{ id: string; code: string }>(
    `SELECT id, code FROM "Unit" WHERE "assetId" = $1 ORDER BY code LIMIT 1`,
    [building],
  );
  await postAction(
    page.request,
    `/assets/${building}/units/new`,
    {
      ...unitFields,
      assetId: building,
      unitId: buildingUnit.id,
      code: buildingUnit.code,
      type: "WHOLE_PROPERTY",
    },
    baseURL!,
  );
  expect(
    (await one<{ type: string }>(`SELECT type FROM "Unit" WHERE id = $1`, [buildingUnit.id])).type,
  ).not.toBe("WHOLE_PROPERTY");
});
