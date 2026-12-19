import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import type { Browser, Page } from "@playwright/test";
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
 * Phase 3: Excel import. Done when the sample owner spreadsheet loads with a
 * clear report of accepted and rejected rows (tests/fixtures/import/README.md).
 * Also: agents' imports are assigned to them, duplicates go to the portfolio
 * manager's list, and other roles and organizations are refused.
 */

const SAMPLE = path.resolve(__dirname, "../fixtures/import/sample-register-ar.xlsx");
const INVENTED = path.resolve(__dirname, "../fixtures/import/invented-owner-file-ar.xlsx");

async function pageAs(browser: Browser, baseURL: string, role: RoleKey, org: "a" | "b" = "a") {
  const ctx = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await ctx.newPage();
  await signIn(page, email(role, org));
  return page;
}

/** Uploads a file through the import screen and waits for its mapping screen. */
async function uploadFile(
  page: Page,
  name: string,
  mimeType: string,
  buffer: Buffer,
  cityForFile: string | null = "riyadh",
) {
  await page.goto("/import");
  await page
    .getByTestId("import-upload-form")
    .locator('input[name="file"]')
    .setInputFiles({ name, mimeType, buffer });
  await page.getByTestId("import-upload-submit").click();
  await page.waitForURL(/\/import\/[^/]+$/);
  await expect(page.getByTestId("import-preview")).toBeVisible();
  // The sample files have no city column: choose one city for the whole file (item 13).
  if (cityForFile) {
    await page.getByTestId("default-city").locator("select").selectOption(cityForFile);
    const saved = page.waitForResponse((r) => r.request().method() === "POST");
    await page.getByTestId("mapping-save").click();
    await saved;
    await expect(page.getByTestId("import-preview")).toBeVisible();
  }
  return page.url().split("/").pop()!;
}

const csv = (lines: string[]) => Buffer.from("﻿" + lines.join("\r\n"), "utf8");
const count = (page: Page, key: string) => page.getByTestId(`count-${key}`).locator("dd");

test("done when: the sample owner spreadsheet loads with a clear report", async ({
  page,
  baseURL,
}) => {
  await signIn(page, email("manager"));
  const batchId = await uploadFile(
    page,
    "sample-register-ar.xlsx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    await readFile(SAMPLE),
  );

  // The mapping found the header row under the title and suggested each column.
  await expect(page.getByTestId("header-row")).toHaveValue("3");
  await expect(
    page.locator('[data-testid="mapping-row"][data-header="حالة الإشغال"] select'),
  ).toHaveValue("occupancy");
  await expect(page.locator('[data-testid="mapping-row"][data-header="م"] select')).toHaveValue("");

  // Preview: README expectations.
  await expect(count(page, "rows")).toHaveText("18");
  await expect(count(page, "accepted")).toHaveText("10");
  await expect(count(page, "rejected")).toHaveText("7");
  await expect(count(page, "duplicate")).toHaveText("1");
  await expect(count(page, "assets")).toHaveText("5");
  await expect(count(page, "units")).toHaveText("8");
  await expect(count(page, "owners")).toHaveText("2");
  const rejectedRows = page.getByTestId("rejected-row");
  await expect(rejectedRows).toHaveCount(7);
  // The totals row at the foot of the file is skipped quietly.
  await expect(page.locator('[data-testid="rejected-row"][data-row="23"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="rejected-row"][data-row="16"]')).toContainText(
    "نوع الأصل: القيمة «فيلا» غير معروفة",
  );
  await expect(page.locator('[data-testid="rejected-row"][data-row="22"]')).toContainText(
    "أدخل مبلغًا بخانتين عشريتين على الأكثر",
  );
  await expect(page.getByTestId("converted-date")).toHaveText(
    "الصف 21، تاريخ بداية الشغور: \u20661447/03/12\u2069 هـ ← \u20662025-09-04\u2069",
  );
  await expect(page.getByTestId("duplicate-rows")).toContainText("15");

  // Unknown words are offered for translation.
  await expect(page.getByTestId("unknown-words")).toContainText("فيلا");
  await expect(page.getByTestId("unknown-words")).toContainText("ممتازة");

  // Rejected rows download as Excel with a reason column.
  const download = await page.request.get(`${baseURL}/api/imports/${batchId}/rejected`);
  expect(download.status()).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await download.body()) as unknown as ArrayBuffer);
  const sheet = book.worksheets[0];
  expect(sheet.rowCount).toBe(8);
  expect(sheet.getRow(1).getCell(19).value).toBe("سبب الرفض");
  expect(sheet.getRow(2).getCell(19).value).toBe("رمز الأصل: هذا الحقل مطلوب.");

  // Nothing is in the register before confirming.
  const before = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "Asset" WHERE code LIKE 'DM-%'`,
  );
  expect(before.n).toBe(0);

  await page.getByTestId("import-confirm").click();
  await expect(page.getByTestId("import-done")).toContainText("تم الاستيراد: 5 أصول");

  const saved = await pool.query(
    `SELECT a.code, a."reviewStatus", a."agentId", a."importBatchId", o.name AS owner,
            (SELECT count(*)::int FROM "Unit" u WHERE u."assetId" = a.id) AS units
       FROM "Asset" a JOIN "Owner" o ON o.id = a."ownerId"
      WHERE a.code LIKE 'DM-%' ORDER BY a.code`,
  );
  expect(saved.rows.map((r) => [r.code, r.units])).toEqual([
    ["DM-BLD-001", 4],
    ["DM-LND-001", 0],
    ["DM-LND-002", 0],
    ["DM-WHS-001", 3],
    ["DM-WHS-003", 1],
  ]);
  for (const r of saved.rows) {
    // Imported assets go straight to the review queue.
    expect(r.reviewStatus).toBe("PENDING");
    expect(r.agentId).toBeNull();
    expect(r.importBatchId).toBe(batchId);
  }
  const hijri = await one<{ d: string }>(
    `SELECT to_char(u."vacancyStartDate", 'YYYY-MM-DD') AS d FROM "Unit" u
       JOIN "Asset" a ON a.id = u."assetId" WHERE a.code = 'DM-WHS-003'`,
  );
  expect(hijri.d).toBe("2025-09-04");

  const dup = await one<{ code: string; reason: string; status: string }>(
    `SELECT code, reason, status FROM "ImportDuplicate" WHERE "batchId" = $1`,
    [batchId],
  );
  expect(dup).toEqual({ code: "DM-LND-001", reason: "inFile", status: "PENDING" });

  // Every change is in the audit log under the manager.
  const audited = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "AuditLog" WHERE "userId" = $1 AND entity = 'Asset'
       AND action = 'CREATE' AND after->>'importBatchId' = $2`,
    [await userId(email("manager")), batchId],
  );
  expect(audited.n).toBe(5);
});

test("an agent's import is assigned to that agent; unknown words can be translated", async ({
  page,
}) => {
  await signIn(page, email("agent"));
  const batchId = await uploadFile(
    page,
    "agent.csv",
    "text/csv",
    csv([
      "المالك,رمز الأصل,نوع الأصل,الحي,المساحة",
      "مالك الوكيل (تجريبي),E2E-AGT-001,قطعة أرض,الملقا,1500",
      "مالك الوكيل (تجريبي),A-BLD-001,مبنى,العليا,900",
    ]),
  );
  await expect(count(page, "rejected")).toHaveText("1");
  await expect(count(page, "duplicate")).toHaveText("1");

  // "قطعة أرض" is not a known word: translate it to land.
  await page.getByLabel("نوع الأصل: قطعة أرض").selectOption("LAND");
  await page.getByTestId("mapping-save").click();
  await expect(count(page, "rejected")).toHaveText("0");
  await expect(count(page, "assets")).toHaveText("1");

  await page.getByTestId("import-confirm").click();
  await expect(page.getByTestId("import-done")).toBeVisible();

  const asset = await one<{ agentId: string; agentUser: string }>(
    `SELECT a."agentId", u.email AS "agentUser" FROM "Asset" a
       JOIN "user" u ON u."agentId" = a."agentId" WHERE a.code = 'E2E-AGT-001'`,
  );
  expect(asset.agentUser).toBe(email("agent"));
  const owner = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "Owner" WHERE name = 'مالك الوكيل (تجريبي)'`,
  );
  expect(owner.n).toBe(1);
  // The code that exists went to the duplicates list, not into the register.
  const dup = await one<{ reason: string }>(
    `SELECT reason FROM "ImportDuplicate" WHERE "batchId" = $1`,
    [batchId],
  );
  expect(dup.reason).toBe("existing");

  // The translated word is remembered for the organization.
  const mapping = await one<{ values: Record<string, Record<string, string>> }>(
    `SELECT m.values FROM "ImportMapping" m JOIN "Organization" o ON o.id = m."organizationId"
      JOIN "user" u ON u."organizationId" = o.id WHERE u.email = $1`,
    [email("agent")],
  );
  expect(mapping.values.type["قطعة أرض"]).toBe("LAND");
});

for (const role of ["owner", "reviewer", "finance", "admin"] as const) {
  test(`${role} cannot open the import screen or upload`, async ({ page }) => {
    await signIn(page, email(role));
    await expect(page.getByTestId("nav-import")).toHaveCount(0);
    await page.goto("/import");
    await expect(page.getByTestId("access-denied")).toBeVisible();
    const res = await page.request.post("/api/imports", {
      multipart: { file: { name: "x.csv", mimeType: "text/csv", buffer: csv(["a,b,c"]) } },
    });
    expect(res.status()).toBe(403);
  });
}

test("imports are refused across organizations, other agents and roles", async ({
  browser,
  baseURL,
}) => {
  // The portfolio manager of A uploads a file and leaves it in preview.
  const managerA = await pageAs(browser, baseURL!, "manager");
  const batchId = await uploadFile(
    managerA,
    "pending.csv",
    "text/csv",
    csv(["المالك,رمز الأصل,نوع الأصل", "مالك (تجريبي),E2E-PEND-001,أرض"]),
  );
  // Load the page in full so the form carries its server action reference.
  const preview = `/import/${batchId}`;
  await managerA.goto(preview);
  const fields = await formFields(
    managerA,
    '[data-testid="import-preview"] form:has([data-testid="import-confirm"])',
  );

  const tries: [RoleKey, "a" | "b"][] = [
    ["manager", "b"], // another organization
    ["agent", "b"],
    ["agent", "a"], // same organization, but not the agent's import
    ["reviewer", "a"], // role not allowed
  ];
  for (const [role, org] of tries) {
    const other = await pageAs(browser, baseURL!, role, org);
    await other.goto(preview);
    await expect(
      other.getByTestId(role === "reviewer" ? "access-denied" : "import-not-found"),
    ).toBeVisible();
    expect((await other.request.get(`/api/imports/${batchId}/rejected`)).status()).toBe(403);

    const uid = await userId(email(role, org));
    const denied = await deniedCount(uid, "action:confirmImport");
    await postAction(other.request, preview, fields, baseURL!);
    expect(await deniedCount(uid, "action:confirmImport")).toBe(denied + 1);
    await other.context().close();
  }

  const batch = await one<{ status: string }>(`SELECT status FROM "ImportBatch" WHERE id = $1`, [
    batchId,
  ]);
  expect(batch.status).toBe("PREVIEW");
  const saved = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "Asset" WHERE code = 'E2E-PEND-001'`,
  );
  expect(saved.n).toBe(0);

  // The duplicates list is the manager's only.
  const agent = await pageAs(browser, baseURL!, "agent");
  await agent.goto("/import");
  await expect(agent.getByTestId("duplicates-link")).toHaveCount(0);
  await managerA.context().close();
  await agent.context().close();
});

test("the portfolio manager applies or dismisses duplicates; others are refused", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageAs(browser, baseURL!, "manager");
  await uploadFile(
    manager,
    "dups.csv",
    "text/csv",
    csv([
      "المالك,رمز الأصل,نوع الأصل,الحي,المساحة,رقم الوحدة,نوع الوحدة,مساحة الوحدة,حالة الإشغال",
      "مالك (تجريبي),A-WHS-001,مستودع,السلي,3000,W1,مستودع فرعي,1400,مؤجرة",
      "مالك (تجريبي),A-WHS-001,مستودع,السلي,3000,W9,مستودع فرعي,600,شاغرة",
      "مالك (تجريبي),A-LND-001,أرض,الدرعية,777,,,,",
    ]),
  );
  await expect(count(manager, "duplicate")).toHaveText("3");
  await manager.getByTestId("import-confirm").click();
  await expect(manager.getByTestId("import-done")).toBeVisible();

  await manager.goto("/import/duplicates");
  const warehouse = manager.locator('[data-testid="duplicate-item"][data-code="A-WHS-001"]');
  const land = manager.locator('[data-testid="duplicate-item"][data-code="A-LND-001"]');
  const row = (item: typeof land, field: string) =>
    item.locator(`[data-testid="compare-row"][data-field="${field}"]`);

  // Differences are highlighted; equal values and blank file cells are not.
  await expect(row(land, "district")).toHaveAttribute("data-differs", "yes");
  await expect(row(land, "district")).toContainText("النرجس");
  await expect(row(land, "district")).toContainText("الدرعية");
  await expect(row(land, "deedNumber")).toHaveAttribute("data-differs", "no");
  await expect(row(warehouse, "areaSqm")).toHaveAttribute("data-differs", "no");
  await expect(row(warehouse, "unit:W1:occupancy")).toHaveAttribute("data-differs", "yes");
  await expect(row(warehouse, "unit:W9:areaSqm")).toHaveAttribute("data-differs", "yes");

  // Capture the apply form, then try it as other users before the manager acts.
  const fields = await formFields(
    manager,
    '[data-testid="duplicate-item"][data-code="A-LND-001"] form:has([data-testid="duplicate-apply"])',
  );
  for (const [role, org] of [
    ["agent", "a"],
    ["manager", "b"],
  ] as const) {
    const other = await pageAs(browser, baseURL!, role, org);
    await other.goto("/import/duplicates");
    if (role === "agent") await expect(other.getByTestId("access-denied")).toBeVisible();
    else await expect(other.locator('[data-code="A-LND-001"]')).toHaveCount(0);
    const uid = await userId(email(role, org));
    const denied = await deniedCount(uid, "action:applyDuplicate");
    await postAction(other.request, "/import/duplicates", fields, baseURL!);
    expect(await deniedCount(uid, "action:applyDuplicate")).toBe(denied + 1);
    await other.context().close();
  }
  const landAfterTries = await one<{ district: string }>(
    `SELECT district FROM "Asset" WHERE code = 'A-LND-001'`,
  );
  expect(landAfterTries.district).toBe("النرجس");

  // Apply the warehouse row: units updated and added, owner kept, back to draft.
  const ownerBefore = await one<{ ownerId: string }>(
    `SELECT "ownerId" FROM "Asset" WHERE code = 'A-WHS-001'`,
  );
  await warehouse.getByTestId("duplicate-apply").click();
  await expect(warehouse).toHaveCount(0);
  const units = await pool.query(
    `SELECT u.code, u.occupancy, u."areaSqm"::text AS area FROM "Unit" u
       JOIN "Asset" a ON a.id = u."assetId" WHERE a.code = 'A-WHS-001' ORDER BY u.code`,
  );
  expect(units.rows).toEqual([
    { code: "W1", occupancy: "OCCUPIED", area: "1400.00" },
    { code: "W2", occupancy: "VACANT", area: "1400.00" },
    { code: "W9", occupancy: "VACANT", area: "600.00" },
  ]);
  const warehouseAfter = await one<{ ownerId: string; reviewStatus: string }>(
    `SELECT "ownerId", "reviewStatus" FROM "Asset" WHERE code = 'A-WHS-001'`,
  );
  expect(warehouseAfter).toEqual({ ownerId: ownerBefore.ownerId, reviewStatus: "PENDING" });

  // Dismiss the land row: nothing changes in the register.
  await land.getByTestId("duplicate-dismiss").click();
  await expect(land).toHaveCount(0);
  const landAfter = await one<{ district: string; areaSqm: string }>(
    `SELECT district, "areaSqm"::text AS "areaSqm" FROM "Asset" WHERE code = 'A-LND-001'`,
  );
  expect(landAfter).toEqual({ district: "النرجس", areaSqm: "6200.00" });

  const resolved = await pool.query(
    `SELECT code, status, "resolvedById" IS NOT NULL AS by FROM "ImportDuplicate"
      WHERE code IN ('A-WHS-001', 'A-LND-001') ORDER BY code, status`,
  );
  expect(resolved.rows).toEqual([
    { code: "A-LND-001", status: "DISMISSED", by: true },
    { code: "A-WHS-001", status: "APPLIED", by: true },
  ]);
  await manager.context().close();
});

test("cells that do not belong to the asset type are left out and noted", async ({ page }) => {
  await signIn(page, email("manager"));
  await uploadFile(
    page,
    "warehouse-value.csv",
    "text/csv",
    csv([
      "المالك,رمز الأصل,نوع الأصل,القيمة التقديرية,داخل النطاق العمراني",
      "مالك (تجريبي),E2E-WHS-VAL,مستودع,500000,نعم",
    ]),
  );
  await expect(count(page, "accepted")).toHaveText("1");
  await expect(count(page, "rejected")).toHaveText("0");
  // A warehouse keeps its value (Phase 8); only the urban boundary is left out.
  const note = page.locator('[data-testid="row-note"][data-row="2"]');
  await expect(note).toContainText("داخل النطاق العمراني: «نعم» لم تُحفظ");
  await expect(note).not.toContainText("القيمة");
  await page.getByTestId("import-cancel").click();
  await page.waitForURL(/\/import$/);
});

test("the invented owner file: the register sheet is chosen and the user can switch", async ({
  browser,
  baseURL,
}) => {
  const page = await pageAs(browser, baseURL!, "manager");
  const batchId = await uploadFile(
    page,
    "invented-owner-file-ar.xlsx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    await readFile(INVENTED),
  );

  // The summary sheet comes first; the register sheet was picked instead.
  const sheet = page.getByTestId("sheet-select");
  await expect(sheet).toHaveValue("الأملاك");
  await expect(page.getByTestId("header-row")).toHaveValue("3");
  for (const header of ["اسم المستأجر", "جوال المستأجر"]) {
    await expect(
      page.locator(`[data-testid="mapping-row"][data-header="${header}"] select`),
    ).toHaveValue("");
  }
  await expect(count(page, "rows")).toHaveText("14");
  await expect(count(page, "accepted")).toHaveText("10");
  await expect(count(page, "rejected")).toHaveText("3");
  await expect(count(page, "duplicate")).toHaveText("1");

  // Another organization's manager cannot change the sheet.
  // Load the page in full so the form carries its server action reference.
  const preview = `/import/${batchId}`;
  await page.goto(preview);
  const fields = await formFields(page, '[data-testid="mapping-form"]');
  const other = await pageAs(browser, baseURL!, "manager", "b");
  const uid = await userId(email("manager", "b"));
  const denied = await deniedCount(uid, "action:updateImportMapping");
  await postAction(other.request, preview, { ...fields, sheet: "ملخص" }, baseURL!);
  expect(await deniedCount(uid, "action:updateImportMapping")).toBe(denied + 1);
  await other.context().close();
  const stored = await one<{ sheetName: string }>(
    `SELECT "sheetName" FROM "ImportBatch" WHERE id = $1`,
    [batchId],
  );
  expect(stored.sheetName).toBe("الأملاك");

  // The colloquial word is translated once on the mapping screen.
  await page.getByLabel("حالة الإشغال: فاضي").selectOption("VACANT");
  await page.getByTestId("mapping-save").click();
  await expect(count(page, "rejected")).toHaveText("2");

  // Switching to the summary sheet suggests its columns afresh: nothing to import.
  await sheet.selectOption("ملخص");
  await page.getByTestId("mapping-save").click();
  await expect(page.getByTestId("sheet-select")).toHaveValue("ملخص");
  await expect(page.getByTestId("import-missing")).toBeVisible();
  await expect(page.getByTestId("import-confirm")).toBeDisabled();

  // And back: the header row and columns are found again.
  await page.getByTestId("sheet-select").selectOption("الأملاك");
  await page.getByTestId("mapping-save").click();
  await expect(page.getByTestId("sheet-select")).toHaveValue("الأملاك");
  await expect(page.getByTestId("header-row")).toHaveValue("3");
  await expect(count(page, "accepted")).toHaveText("11");
  await expect(count(page, "rejected")).toHaveText("2");

  await page.getByTestId("import-cancel").click();
  await page.waitForURL(/\/import$/);
  await page.context().close();
});
