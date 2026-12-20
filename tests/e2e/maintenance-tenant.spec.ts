import type { Browser } from "@playwright/test";
import { PDF, PNG } from "../support/files";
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
 * The tenant's link and QR code (after-pilot item 1, step 3), from the "done when":
 * - The manager creates a unit's link; agents on the property see it and its
 *   QR code but cannot create or replace it (refused and logged).
 * - A tenant reports a problem without signing in; it waits in the tenant
 *   list as "received" and becomes a working request only when staff accept it.
 * - A wrong or replaced link shows a generic message and nothing about the property.
 * - Bad input, wrong photo types, the hourly and daily limits are refused.
 * - The phone and description never reach the audit log; another company is refused.
 *
 * All test data is invented.
 */

const DESC = "تسرب ماء تحت المغسلة للاختبار";
const PHONE = "0551234567";
const NAME = "مبلّغ اختبار البلاغ";

test.describe.configure({ mode: "serial" });

async function pageFor(
  browser: Browser,
  baseURL: string | undefined,
  role: RoleKey | null,
  org: "a" | "b" = "a",
) {
  const context = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  if (role) await signIn(page, email(role, org));
  return page;
}

type Unit = { id: string; assetId: string; code: string };
let unit: Unit;
let spare: Unit;

async function cleanUp() {
  const ids = `SELECT id FROM "MaintenanceRequest" WHERE description LIKE '%للاختبار%'`;
  await pool.query(`DELETE FROM "Attachment" WHERE "maintenanceRequestId" IN (${ids})`);
  await pool.query(`DELETE FROM "MaintenanceRequest" WHERE description LIKE '%للاختبار%'`);
  if (unit && spare) {
    await pool.query(`UPDATE "Unit" SET "maintenanceToken" = NULL WHERE id = ANY($1)`, [
      [unit.id, spare.id],
    ]);
  }
}

test.beforeAll(async () => {
  const rows = await pool.query<Unit>(
    `SELECT u.id, u."assetId", u.code FROM "Unit" u JOIN "Asset" a ON a.id = u."assetId"
      WHERE a.code = 'A-BLD-001' ORDER BY u.code LIMIT 2`,
  );
  [unit, spare] = rows.rows;
  await cleanUp();
});
test.afterAll(cleanUp);

const token = async (id: string) =>
  (
    await one<{ t: string | null }>(`SELECT "maintenanceToken" AS t FROM "Unit" WHERE id = $1`, [
      id,
    ])
  ).t;

const unitPath = (u: Unit) => `/assets/${u.assetId}/units/${u.id}`;

let firstToken = "";
let requestId = "";

test("the manager creates the link; the agent sees it but cannot replace it", async ({
  browser,
  baseURL,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto(unitPath(unit));
  const panel = manager.getByTestId("tenant-link-panel");
  await expect(panel.getByTestId("tenant-link-none")).toBeVisible();
  await manager.getByTestId("link-save").click();
  await expect(panel.getByTestId("tenant-qr").locator("svg")).toBeVisible();
  firstToken = (await token(unit.id))!;
  expect(firstToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
  await expect(panel.getByTestId("tenant-link-url")).toContainText(`/m/${firstToken}`);
  // The token never reaches the audit log.
  const audit = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "AuditLog" WHERE entity = 'Unit' AND "entityId" = $1
       AND ("after"::text LIKE $2 OR "before"::text LIKE $2)`,
    [unit.id, `%${firstToken}%`],
  );
  expect(audit.n).toBe(0);

  // The printable sheet shows the code and the unit, nothing about the tenant.
  await manager.getByTestId("tenant-qr-sheet").click();
  await expect(manager.getByTestId("sheet-qr").locator("svg")).toBeVisible();
  await expect(manager.getByTestId("qr-print")).toBeVisible();

  // Capture the action form for the direct calls below.
  await manager.goto(unitPath(unit));
  const fields = await formFields(manager, '[data-testid="link-form"]');

  // The agent assigned to the property sees the link but has no button.
  const agent = await pageFor(browser, baseURL, "agent");
  await agent.goto(unitPath(unit));
  await expect(agent.getByTestId("tenant-link-url")).toContainText(`/m/${firstToken}`);
  await expect(agent.getByTestId("link-save")).toHaveCount(0);
  // Calling the action anyway is refused and logged, and the link stays.
  const auid = await userId(email("agent"));
  const before = await deniedCount(auid, "action:maintenanceLink");
  await postAction(agent.request, unitPath(unit), fields, baseURL!);
  expect(await deniedCount(auid, "action:maintenanceLink")).toBe(before + 1);
  expect(await token(unit.id)).toBe(firstToken);

  // Owners and finance do not see the panel; finance cannot open the sheet.
  for (const role of ["owner", "finance"] as const) {
    const p = await pageFor(browser, baseURL, role);
    await p.goto(unitPath(unit));
    await expect(p.getByTestId("page-unit")).toBeVisible();
    await expect(p.getByTestId("tenant-link-panel"), role).toHaveCount(0);
  }
  const finance = await pageFor(browser, baseURL, "finance");
  const fuid = await userId(email("finance"));
  const fBefore = await deniedCount(fuid, "page:unitQr");
  await finance.goto(`${unitPath(unit)}/qr`);
  await expect(finance.getByTestId("page-unit-qr")).toHaveCount(0);
  expect(await deniedCount(fuid, "page:unitQr")).toBe(fBefore + 1);
});

test("a tenant reports without signing in; staff accept it", async ({ browser, baseURL }) => {
  const tenant = await pageFor(browser, baseURL, null);
  await tenant.goto(`/m/${firstToken}`);
  await expect(tenant.getByTestId("tenant-unit")).toContainText(unit.code);
  // The header gives the property's type and district, never its name or code.
  const { district } = await one<{ district: string }>(
    `SELECT district FROM "Asset" WHERE code = 'A-BLD-001'`,
  );
  await expect(tenant.getByTestId("tenant-place")).toContainText(district);
  await expect(tenant.getByTestId("tenant-header")).not.toContainText("عمارة العليا A");
  await expect(tenant.getByTestId("tenant-header")).not.toContainText("A-BLD-001");
  await expect(tenant.getByTestId("tenant-footer")).toBeVisible();
  // Six tiles in the fixed order, each mapped by the company (seed mapping).
  await expect(tenant.getByTestId("tenant-tile")).toHaveCount(6);
  await expect(tenant.getByTestId("tenant-tile").first()).toHaveAttribute(
    "data-category",
    "ELECTRICAL",
  );

  // Missing fields are named; nothing is saved.
  await tenant.getByTestId("tenant-submit").click();
  await expect(tenant.getByTestId("tenant-error-category")).toBeVisible();
  await expect(tenant.getByTestId("tenant-error-phone")).toBeVisible();

  const plumbing = tenant.locator('[data-testid="tenant-tile"][data-category="PLUMBING"]');
  await plumbing.click();
  await expect(plumbing.locator("input")).toBeChecked();
  await tenant.getByTestId("tenant-description").fill(DESC);
  await tenant.getByTestId("tenant-name").fill(NAME);
  await tenant.getByTestId("tenant-phone").fill(PHONE);
  await tenant.getByTestId("tenant-photos").setInputFiles({
    name: "leak.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await expect(tenant.getByTestId("tenant-thumb")).toHaveCount(1);
  await tenant.getByTestId("tenant-submit").click();
  await expect(tenant.getByTestId("tenant-sent")).toBeVisible();

  const row = await one<{
    id: string;
    status: string;
    source: string;
    createdById: string | null;
    ticketNumber: string;
    category: string;
    reporterName: string;
    job: string;
  }>(
    `SELECT m.id, m.status, m.source, m."createdById", m."ticketNumber", m.category,
            m."reporterName", j.name AS job
       FROM "MaintenanceRequest" m JOIN "JobType" j ON j.id = m."jobTypeId"
      WHERE m.description = $1`,
    [DESC],
  );
  requestId = row.id;
  expect(row).toMatchObject({
    status: "RECEIVED",
    source: "TENANT",
    createdById: null,
    category: "PLUMBING",
    reporterName: NAME,
    job: "سباكة",
  });
  // The confirmation shows the ticket number from the database and the time.
  expect(row.ticketNumber).toMatch(/^MT-\d{4}-\d{4}$/);
  await expect(tenant.getByTestId("tenant-ticket")).toHaveText(`#${row.ticketNumber}`);
  await expect(tenant.getByTestId("tenant-sent-at")).toContainText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
  await expect(tenant.getByTestId("tenant-share")).toBeVisible();
  const photo = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM "Attachment" WHERE "maintenanceRequestId" = $1 AND kind = 'MAINTENANCE_PHOTO' AND "uploadedById" IS NULL`,
    [requestId],
  );
  expect(photo.n).toBe(1);

  // The phone and description never reach the audit log.
  const audit = await one<{ n: number; leak: number }>(
    `SELECT count(*)::int AS n,
            count(*) FILTER (WHERE "after"::text LIKE $2 OR "after"::text LIKE $3
                                OR "after"::text LIKE $4)::int AS leak
       FROM "AuditLog" WHERE "entityId" = $1`,
    [requestId, `%${PHONE}%`, "%تسرب%", `%${NAME}%`],
  );
  expect(audit.n).toBeGreaterThan(0);
  expect(audit.leak).toBe(0);

  // Staff see it in the tenant list, not yet among working requests.
  const agent = await pageFor(browser, baseURL, "agent");
  await agent.goto("/maintenance");
  const inboxRow = agent.locator(`[data-testid="inbox-row"][data-id="${requestId}"]`);
  await expect(inboxRow).toBeVisible();
  await expect(inboxRow.getByTestId("request-ticket")).toHaveText(row.ticketNumber);
  await expect(agent.locator(`[data-testid="request-row"][data-id="${requestId}"]`)).toHaveCount(0);

  // The request page shows the phone and the photo to staff; accepting moves it.
  await agent.goto(`/maintenance/${requestId}`);
  await expect(agent.getByTestId("page-request")).toHaveAttribute("data-status", "RECEIVED");
  await expect(agent.getByTestId("page-request")).toContainText(PHONE);
  await expect(agent.getByTestId("request-ticket")).toHaveText(`#${row.ticketNumber}`);
  await expect(agent.getByTestId("request-reporter")).toContainText(NAME);
  await expect(agent.getByTestId("request-category")).toContainText("سباكة");
  await expect(agent.getByTestId("request-photos").locator("img")).toHaveCount(1);
  await agent.getByTestId("accept-submit").click();
  await expect(agent.getByTestId("page-request")).toHaveAttribute("data-status", "ACCEPTED");
  await agent.goto("/maintenance");
  await expect(agent.locator(`[data-testid="request-row"][data-id="${requestId}"]`)).toBeVisible();
  await expect(agent.getByTestId("tenant-inbox")).toHaveCount(0);
});

test("a wrong or replaced link shows nothing about the property", async ({
  browser,
  baseURL,
  request,
}) => {
  const tenant = await pageFor(browser, baseURL, null);
  for (const bad of ["nope", "A".repeat(32)]) {
    await tenant.goto(`/m/${bad}`);
    await expect(tenant.getByTestId("tenant-link-invalid")).toBeVisible();
    await expect(tenant.getByTestId("tenant-form")).toHaveCount(0);
    await expect(tenant.locator("body")).not.toContainText(unit.code);
    const res = await request.post(`/api/public/maintenance/${bad}`, {
      multipart: { category: "PLUMBING", description: DESC, phone: PHONE },
      headers: { "x-forwarded-for": freshIp() },
    });
    expect(res.status()).toBe(404);
  }

  // The manager replaces the link; the old one stops working at once.
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto(unitPath(unit));
  manager.once("dialog", (d) => d.accept());
  await manager.getByTestId("link-save").click();
  await expect.poll(async () => token(unit.id)).not.toBe(firstToken);
  const newToken = (await token(unit.id))!;
  await expect(manager.getByTestId("tenant-link-url")).toContainText(`/m/${newToken}`);

  await tenant.goto(`/m/${firstToken}`);
  await expect(tenant.getByTestId("tenant-link-invalid")).toBeVisible();
  await expect(tenant.locator("body")).not.toContainText(unit.code);
  const old = await request.post(`/api/public/maintenance/${firstToken}`, {
    multipart: { category: "PLUMBING", description: DESC, phone: PHONE },
    headers: { "x-forwarded-for": freshIp() },
  });
  expect(old.status()).toBe(404);
  await tenant.goto(`/m/${newToken}`);
  await expect(tenant.getByTestId("tenant-form")).toBeVisible();
});

test("bad input, wrong photos and the limits are refused", async ({
  browser,
  baseURL,
  request,
}) => {
  const manager = await pageFor(browser, baseURL, "manager");
  await manager.goto(unitPath(spare));
  await manager.getByTestId("link-save").click();
  await expect(manager.getByTestId("tenant-link-url")).toBeVisible();
  const t = (await token(spare.id))!;
  const url = `/api/public/maintenance/${t}`;
  const send = (ip: string, extra: Record<string, unknown> = {}) =>
    request.post(url, {
      multipart: {
        category: "PLUMBING",
        description: `بلاغ ${ip} للاختبار`,
        phone: PHONE,
        ...extra,
      },
      headers: { "x-forwarded-for": ip },
    });
  const count = async () =>
    (
      await one<{ n: number }>(
        `SELECT count(*)::int AS n FROM "MaintenanceRequest" WHERE "unitId" = $1`,
        [spare.id],
      )
    ).n;

  // Bad phone, a PDF as a photo, four photos: refused, nothing saved.
  const bad = await send(freshIp(), { phone: "abc" });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).fieldErrors).toEqual({ phone: "phone" });
  const pdf = await send(freshIp(), {
    photos: { name: "x.png", mimeType: "image/png", buffer: PDF },
  });
  expect((await pdf.json()).fieldErrors).toEqual({ photos: "photoType" });
  const four = new FormData();
  four.set("category", "PLUMBING");
  four.set("description", "أربع صور للاختبار");
  four.set("phone", PHONE);
  for (let i = 0; i < 4; i += 1) {
    four.append("photos", new Blob([PNG], { type: "image/png" }), `p${i}.png`);
  }
  const many = await request.post(url, {
    multipart: four,
    headers: { "x-forwarded-for": freshIp() },
  });
  expect((await many.json()).fieldErrors).toEqual({ photos: "tooManyPhotos" });
  // The hidden field filled in: answered as if sent, nothing saved.
  const trap = await send(freshIp(), { website: "spam.example" });
  expect(trap.status()).toBe(201);
  expect(await count()).toBe(0);

  // Five an hour from one address, the sixth refused.
  const ip = freshIp();
  for (let i = 0; i < 5; i += 1) expect((await send(ip)).status()).toBe(201);
  const sixth = await send(ip);
  expect(sixth.status()).toBe(429);
  expect((await sixth.json()).fieldErrors).toEqual({ _form: "tooManyRequests" });

  // Ten a day on one unit, from any address.
  for (let i = 0; i < 5; i += 1) expect((await send(freshIp())).status()).toBe(201);
  expect((await send(freshIp())).status()).toBe(429);
  expect(await count()).toBe(10);
});

test("another company's manager cannot set this company's links", async ({ browser, baseURL }) => {
  const managerA = await pageFor(browser, baseURL, "manager");
  await managerA.goto(unitPath(unit));
  const fields = await formFields(managerA, '[data-testid="link-form"]');
  const before = await token(unit.id);

  const managerB = await pageFor(browser, baseURL, "manager", "b");
  const buid = await userId(email("manager", "b"));
  const denied = await deniedCount(buid, "action:maintenanceLink");
  await postAction(managerB.request, unitPath(unit), fields, baseURL!);
  expect(await deniedCount(buid, "action:maintenanceLink")).toBe(denied + 1);
  expect(await token(unit.id)).toBe(before);

  // Company B cannot open A's unit page or QR sheet either.
  const qrDenied = await deniedCount(buid, "page:unitQr");
  await managerB.goto(`${unitPath(unit)}/qr`);
  await expect(managerB.getByTestId("access-denied")).toBeVisible();
  await expect(managerB.getByTestId("page-unit-qr")).toHaveCount(0);
  expect(await deniedCount(buid, "page:unitQr")).toBe(qrDenied + 1);
});
