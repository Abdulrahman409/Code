import type { APIRequestContext, Browser, Page } from "@playwright/test";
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
 * Who sees compliance (after-pilot item 5, step 3), from the "done when":
 * - Reviewers see nothing: the page, the section and the files are refused.
 * - Owners see only their own properties; agents only their assigned ones.
 * - Owners and finance read but cannot record, renew or mark applied for.
 * - Only the manager and the admin keep the document types.
 * - Another company's IDs are refused and logged; files are served only
 *   through the attachments route, and only to those who may read them.
 *
 * All test data is invented.
 */

const P = "e2e-cmp-acc";
const MINE = `${P}-mine`; // on A-BLD-001, assigned to agent A
const UNASSIGNED = `${P}-whs`; // on A-WHS-001, not assigned to agent A
const OTHER = `${P}-other`; // on a property of another owner
const OTHER_CODE = "A-E2E-CMP-OTHER";

test.describe.configure({ mode: "serial" });

async function pageFor(
  browser: Browser,
  baseURL: string | undefined,
  role: RoleKey,
  org: "a" | "b" = "a",
) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email(role, org));
  return page;
}

async function cleanUp() {
  await pool.query(`DELETE FROM "Attachment" WHERE id LIKE $1`, [`${P}%`]);
  await pool.query(`DELETE FROM "ComplianceDocument" WHERE id LIKE $1`, [`${P}%`]);
  await pool.query(`DELETE FROM "Asset" WHERE id = $1`, [`${P}-asset`]);
  await pool.query(`DELETE FROM "Owner" WHERE id = $1`, [`${P}-owner`]);
}

let typeId = "";
let bldId = "";

test.beforeAll(async () => {
  await cleanUp();
  const ref = await one<{ org: string; bld: string; whs: string; type: string }>(
    `SELECT b."organizationId" AS org, b.id AS bld, w.id AS whs, t.id AS type
       FROM "Asset" b
       JOIN "Asset" w ON w.code = 'A-WHS-001'
       JOIN "DocumentType" t ON t."organizationId" = b."organizationId"
      WHERE b.code = 'A-BLD-001' AND t.name = 'شهادة سلامة الدفاع المدني'`,
  );
  typeId = ref.type;
  bldId = ref.bld;
  await pool.query(
    `INSERT INTO "Owner" (id, "organizationId", name, "updatedAt") VALUES ($1, $2, 'مالك آخر للاختبار', now())`,
    [`${P}-owner`, ref.org],
  );
  await pool.query(
    `INSERT INTO "Asset" (id, "organizationId", "ownerId", code, type, "reviewStatus", "updatedAt")
     VALUES ($1, $2, $3, $4, 'BUILDING', 'APPROVED', now())`,
    [`${P}-asset`, ref.org, `${P}-owner`, OTHER_CODE],
  );
  const add = (id: string, asset: string) =>
    pool.query(
      `INSERT INTO "ComplianceDocument" (id, "organizationId", "assetId", "documentTypeId", number, "expiryDate", "updatedAt")
       VALUES ($1, $2, $3, $4, 'E2E-ACC', current_date - 5, now())`,
      [id, ref.org, asset, ref.type],
    );
  await add(MINE, ref.bld);
  await add(UNASSIGNED, ref.whs);
  await add(OTHER, `${P}-asset`);
  const file = (doc: string, asset: string) =>
    pool.query(
      `INSERT INTO "Attachment" (id, "organizationId", "assetId", "complianceDocumentId", kind, "storageKey", "fileName", "mimeType", "sizeBytes", "checksumSha256")
       VALUES ($1, $2, $3, $4, 'COMPLIANCE', $5, 'document-1.pdf', 'application/pdf', 1, 'x')`,
      [`${doc}-file`, ref.org, asset, doc, `${P}/${doc}.pdf`],
    );
  await file(MINE, ref.bld);
  await file(OTHER, `${P}-asset`);
});
test.afterAll(cleanUp);

type Captured = { action: string; contentType: string; body: string };

/**
 * The document type form opens on a click, so it has no server-rendered
 * fields to copy. Capture the browser's own save request instead, stop it,
 * and replay it as another user: the server must refuse and log it.
 */
async function captureSave(page: Page, submit: () => Promise<void>): Promise<Captured> {
  let captured: Captured | null = null;
  await page.route("**/compliance", async (route) => {
    const req = route.request();
    const action = req.headers()["next-action"];
    if (req.method() === "POST" && action) {
      captured = {
        action,
        contentType: req.headers()["content-type"],
        body: req.postDataBuffer()!.toString("utf8"),
      };
      await route.abort();
    } else {
      await route.continue();
    }
  });
  await submit();
  await expect.poll(() => captured !== null).toBe(true);
  await page.unroute("**/compliance");
  return captured!;
}

function replay(request: APIRequestContext, c: Captured, baseURL: string, body = c.body) {
  return request.post("/compliance", {
    headers: { "Next-Action": c.action, "Content-Type": c.contentType, Origin: baseURL },
    data: Buffer.from(body, "utf8"),
  });
}

async function openNewType(page: Page) {
  const setup = page.getByTestId("compliance-setup");
  await setup.getByTestId("doc-type-new").click();
  const form = setup.getByTestId("doc-type-form");
  await form.locator('input[name="name"]').fill(`${P}-probe`);
  await form.getByTestId("doc-type-level-PROPERTY").check();
  return form;
}

const alert = (code: string) => `[data-testid="alert-row"][data-asset="${code}"]`;

test("reviewers see nothing of compliance", async ({ browser, baseURL }) => {
  const page = await pageFor(browser, baseURL, "reviewer");
  const uid = await userId(email("reviewer"));

  const before = await deniedCount(uid, "page:compliance");
  await page.goto("/compliance");
  await expect(page.getByTestId("access-denied")).toBeVisible();
  expect(await deniedCount(uid, "page:compliance")).toBe(before + 1);

  await page.goto(`/assets/${bldId}`);
  await expect(page.getByTestId("page-asset")).toBeVisible();
  await expect(page.getByTestId("compliance-section")).toHaveCount(0);
  expect((await page.request.get(`/api/attachments/${MINE}-file`)).status()).toBe(403);

  const add = await deniedCount(uid, "route:compliance.add");
  const res = await page.request.post(`/api/assets/${bldId}/compliance`, {
    multipart: { documentTypeId: typeId },
  });
  expect(res.status()).toBe(403);
  expect(await deniedCount(uid, "route:compliance.add")).toBe(add + 1);
  await page.context().close();
});

test("owners see their own properties, agents their assigned ones", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto("/compliance");
  for (const code of ["A-BLD-001", "A-WHS-001", OTHER_CODE]) {
    await expect(manager.locator(alert(code)).first(), code).toBeVisible();
  }
  await manager.context().close();

  const owner = await pageFor(browser, baseURL, "owner");
  await owner.goto("/compliance");
  await expect(owner.locator(alert("A-BLD-001")).first()).toBeVisible();
  await expect(owner.locator(alert(OTHER_CODE))).toHaveCount(0);
  expect((await owner.request.get(`/api/attachments/${OTHER}-file`)).status()).toBe(403);
  await owner.context().close();

  const agent = await pageFor(browser, baseURL, "agent");
  const uid = await userId(email("agent"));
  await agent.goto("/compliance");
  await expect(agent.locator(alert("A-BLD-001")).first()).toBeVisible();
  await expect(agent.locator(alert("A-WHS-001"))).toHaveCount(0);
  await expect(agent.locator(alert(OTHER_CODE))).toHaveCount(0);

  // A document on a property the agent is not assigned to.
  const before = await deniedCount(uid, "route:compliance.applied");
  const res = await agent.request.post(`/api/compliance/${UNASSIGNED}/applied`, {
    multipart: { appliedAt: "2026-01-01", renewalNote: "للاختبار" },
  });
  expect(res.status()).toBe(403);
  expect(await deniedCount(uid, "route:compliance.applied")).toBe(before + 1);
  await agent.context().close();

  const row = await one<{ applied: string | null }>(
    `SELECT "renewalAppliedAt"::text AS applied FROM "ComplianceDocument" WHERE id = $1`,
    [UNASSIGNED],
  );
  expect(row.applied).toBeNull();
});

test("owners and finance read but cannot record, renew or mark applied for", async ({
  browser,
  baseURL,
}) => {
  for (const role of ["owner", "finance"] as const) {
    const page = await pageFor(browser, baseURL, role);
    const uid = await userId(email(role));
    await page.goto(`/assets/${bldId}`);
    await expect(page.getByTestId("compliance-section"), role).toBeVisible();
    for (const id of ["doc-add", "doc-record", "doc-renew", "doc-applied"]) {
      await expect(page.getByTestId(id), `${role} ${id}`).toHaveCount(0);
    }

    const calls: [string, string, Record<string, string>][] = [
      ["compliance.add", `/api/assets/${bldId}/compliance`, { documentTypeId: typeId }],
      ["compliance.renew", `/api/compliance/${MINE}/renew`, { expiryDate: "2030-01-01" }],
      ["compliance.applied", `/api/compliance/${MINE}/applied`, { appliedAt: "2026-01-01" }],
    ];
    for (const [name, path, multipart] of calls) {
      const before = await deniedCount(uid, `route:${name}`);
      const res = await page.request.post(path, { multipart });
      expect(res.status(), `${role} ${name}`).toBe(403);
      expect(await deniedCount(uid, `route:${name}`), `${role} ${name}`).toBe(before + 1);
    }
    await page.context().close();
  }
  const kept = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "ComplianceDocument" WHERE id LIKE $1 AND ("replacedById" IS NOT NULL OR "renewalAppliedAt" IS NOT NULL)`,
    [`${P}%`],
  );
  expect(Number(kept.n)).toBe(0);
});

test("only the manager and the admin keep the document types", async ({ browser, baseURL }) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto("/compliance");
  const form = await openNewType(manager);
  const save = await captureSave(manager, () => form.getByTestId("doc-type-save").click());
  await manager.context().close();

  const admin = await pageFor(browser, baseURL, "admin");
  await admin.goto("/settings");
  await expect(admin.getByTestId("compliance-setup")).toBeVisible();
  await admin.context().close();

  for (const role of ["agent", "owner", "finance"] as const) {
    const page = await pageFor(browser, baseURL, role);
    const uid = await userId(email(role));
    await page.goto("/compliance");
    await expect(page.getByTestId("page-compliance"), role).toBeVisible();
    await expect(page.getByTestId("compliance-setup"), role).toHaveCount(0);

    const before = await deniedCount(uid, "action:saveDocumentType");
    await replay(page.request, save, baseURL!);
    expect(await deniedCount(uid, "action:saveDocumentType"), role).toBe(before + 1);
    await page.context().close();
  }
  const made = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "DocumentType" WHERE name LIKE $1`,
    [`${P}%`],
  );
  expect(Number(made.n)).toBe(0);
});

test("another company's IDs are refused and logged", async ({ browser, baseURL }) => {
  const page = await pageFor(browser, baseURL, "manager", "b");
  const uid = await userId(email("manager", "b"));

  await page.goto("/compliance");
  await expect(page.getByTestId("page-compliance")).toBeVisible();
  await expect(page.locator(alert("A-BLD-001"))).toHaveCount(0);
  await expect(page.locator(alert(OTHER_CODE))).toHaveCount(0);

  const assetPage = await deniedCount(uid, "page:asset");
  await page.goto(`/assets/${bldId}`);
  await expect(page.getByTestId("access-denied")).toBeVisible();
  expect(await deniedCount(uid, "page:asset")).toBe(assetPage + 1);

  expect((await page.request.get(`/api/attachments/${MINE}-file`)).status()).toBe(403);

  const calls: [string, string, Record<string, string>][] = [
    ["compliance.add", `/api/assets/${bldId}/compliance`, { documentTypeId: typeId }],
    ["compliance.renew", `/api/compliance/${MINE}/renew`, { expiryDate: "2030-01-01" }],
    ["compliance.applied", `/api/compliance/${MINE}/applied`, { appliedAt: "2026-01-01" }],
  ];
  for (const [name, path, multipart] of calls) {
    const before = await deniedCount(uid, `route:${name}`);
    const res = await page.request.post(path, { multipart });
    expect(res.status(), name).toBe(403);
    expect(await deniedCount(uid, `route:${name}`), name).toBe(before + 1);
  }

  // Editing company A's document type: company B's own edit request with
  // A's type id swapped in.
  const mineB = await one<{ id: string }>(
    `SELECT t.id FROM "DocumentType" t JOIN "user" u ON u."organizationId" = t."organizationId"
      WHERE u.email = $1 AND t.name = 'شهادة سلامة الدفاع المدني'`,
    [email("manager", "b")],
  );
  await page.goto("/compliance");
  const row = page.locator('[data-testid="doc-type-row"][data-name="شهادة سلامة الدفاع المدني"]');
  await row.getByTestId("doc-type-edit").click();
  const edit = await captureSave(page, () => row.getByTestId("doc-type-save").click());
  expect(edit.body).toContain(mineB.id);
  const before = await deniedCount(uid, "action:saveDocumentType");
  await replay(page.request, edit, baseURL!, edit.body.split(mineB.id).join(typeId));
  expect(await deniedCount(uid, "action:saveDocumentType")).toBe(before + 1);
  await page.context().close();

  const name = await one<{ name: string }>(`SELECT name FROM "DocumentType" WHERE id = $1`, [
    typeId,
  ]);
  expect(name.name).toBe("شهادة سلامة الدفاع المدني");
  const docs = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "ComplianceDocument" WHERE "assetId" = $1 AND "organizationId" <> (SELECT "organizationId" FROM "Asset" WHERE id = $1)`,
    [bldId],
  );
  expect(Number(docs.n)).toBe(0);
});
