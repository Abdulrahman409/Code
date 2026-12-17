import type { Browser } from "@playwright/test";
import {
  assetId,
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
import { FAKE_IMAGE, PDF, PNG } from "../support/files";

/**
 * Expenses per asset (after-pilot item 2 step 1, decided 17 December 2026):
 * the portfolio manager and finance record an expense with an optional
 * receipt and correct it; every change is audited and nothing is deleted.
 * Agents, reviewers, owners and admins cannot record. Owners see the
 * expenses of their own assets; agents and reviewers do not see them.
 */

const NOTE = "e2e-expense";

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

function form(fields: Record<string, string>, receipt?: { name: string; buffer: Buffer }) {
  return {
    ...fields,
    ...(receipt
      ? {
          receipt: {
            name: receipt.name,
            mimeType: "application/octet-stream",
            buffer: receipt.buffer,
          },
        }
      : {}),
  };
}

test.afterEach(async () => {
  const ids = (
    await pool.query<{ id: string }>(`SELECT id FROM "Expense" WHERE note LIKE $1`, [`${NOTE}%`])
  ).rows.map((r) => r.id);
  if (ids.length === 0) return;
  await pool.query(`DELETE FROM "Attachment" WHERE "expenseId" = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM "AuditLog" WHERE "entityId" = ANY($1)`, [ids]);
  await pool.query(`DELETE FROM "Expense" WHERE id = ANY($1)`, [ids]);
});

for (const role of ["manager", "finance"] as const) {
  test(`${role} records an expense with a receipt and corrects it`, async ({
    browser,
    baseURL,
  }) => {
    const id = await assetId("A-BLD-001");
    const { context, page } = await as(browser, baseURL!, role);
    await page.goto(`/assets/${id}`);
    const section = page.getByTestId("expenses-section");
    await expect(section).toBeVisible();

    const add = section.getByTestId("expense-form");
    await add.locator('select[name="type"]').selectOption("MAINTENANCE");
    await add.locator('input[name="date"]').fill("2026-11-02");
    await add.locator('input[name="amount"]').fill("1250.50");
    await add.locator('input[name="note"]').fill(`${NOTE} ${role}`);
    await add
      .locator('input[name="receipt"]')
      .setInputFiles({ name: "receipt.pdf", mimeType: "application/pdf", buffer: PDF });
    await add.getByTestId("expense-submit").click();

    const row = section.getByTestId("expense-row").filter({ hasText: `${NOTE} ${role}` });
    await expect(row).toHaveCount(1);
    await expect(row.getByTestId("expense-receipt")).toHaveCount(1);
    const expenseId = (await row.getAttribute("data-id"))!;

    const saved = await one<{ type: string; amount: string; date: string; createdById: string }>(
      `SELECT type, amount::text, to_char(date, 'YYYY-MM-DD') AS date, "createdById" FROM "Expense" WHERE id = $1`,
      [expenseId],
    );
    expect(saved).toMatchObject({ type: "MAINTENANCE", amount: "1250.50", date: "2026-11-02" });
    expect(saved.createdById).toBe(await userId(email(role)));

    // The receipt opens through the permission-checked route.
    const href = (await row.getByTestId("expense-receipt").getAttribute("href"))!;
    const file = await page.request.get(href);
    expect(file.status()).toBe(200);
    expect(file.headers()["content-type"]).toBe("application/pdf");

    // Correct it: a different amount and type, plus a second receipt.
    await row.getByTestId("expense-edit").click();
    const edit = row.getByTestId("expense-edit-form");
    await edit.locator('select[name="type"]').selectOption("UTILITIES");
    await edit.locator('input[name="amount"]').fill("1300");
    await edit
      .locator('input[name="receipt"]')
      .setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
    await edit.getByTestId("expense-submit").click();
    await expect(row).toHaveAttribute("data-type", "UTILITIES");
    await expect(row.getByTestId("expense-receipt")).toHaveCount(2);

    const audit = await one<{ before: Record<string, unknown>; after: Record<string, unknown> }>(
      `SELECT before, after FROM "AuditLog" WHERE entity = 'Expense' AND "entityId" = $1 AND action = 'UPDATE' ORDER BY "createdAt" DESC LIMIT 1`,
      [expenseId],
    );
    expect(audit.before.type).toBe("MAINTENANCE");
    expect(audit.after.type).toBe("UTILITIES");
    expect(String(audit.after.amount)).toMatch(/^1300(\.0+)?$/);
    await context.close();
  });
}

test("a bad receipt, a future date and a missing amount save nothing", async ({
  browser,
  baseURL,
}) => {
  const id = await assetId("A-BLD-001");
  const { context, page } = await as(browser, baseURL!, "manager");
  const before = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM "Expense"`)).n;

  const fake = await page.request.post(`/api/assets/${id}/expenses`, {
    multipart: form(
      { type: "UTILITIES", date: "2026-11-01", amount: "100", note: NOTE },
      { name: "photo.jpg", buffer: FAKE_IMAGE },
    ),
  });
  expect(fake.status()).toBe(400);
  expect((await fake.json()).fieldErrors).toEqual({ receipt: "receiptType" });

  const future = await page.request.post(`/api/assets/${id}/expenses`, {
    multipart: form({ type: "UTILITIES", date: "2099-01-01", amount: "100", note: NOTE }),
  });
  expect(future.status()).toBe(400);
  expect((await future.json()).fieldErrors).toEqual({ date: "expenseFuture" });

  const missing = await page.request.post(`/api/assets/${id}/expenses`, {
    multipart: form({ type: "UTILITIES", date: "2026-11-01", amount: "", note: NOTE }),
  });
  expect(missing.status()).toBe(400);
  expect((await missing.json()).fieldErrors.amount).toBe("required");

  expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM "Expense"`)).n).toBe(before);
  await context.close();
});

for (const role of ["agent", "reviewer", "owner", "admin"] as const) {
  test(`${role} cannot record or correct an expense`, async ({ browser, baseURL }) => {
    const id = await assetId("A-BLD-001");
    const manager = await as(browser, baseURL!, "manager");
    const made = await manager.page.request.post(`/api/assets/${id}/expenses`, {
      multipart: form({ type: "MANAGEMENT", date: "2026-10-01", amount: "500", note: NOTE }),
    });
    expect(made.status()).toBe(201);
    const expenseId = (await made.json()).expense.id as string;
    await manager.context.close();

    const { context, page } = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const createDenied = await deniedCount(uid, "route:expenses.create");
    const updateDenied = await deniedCount(uid, "route:expenses.update");

    const post = await page.request.post(`/api/assets/${id}/expenses`, {
      multipart: form({ type: "MANAGEMENT", date: "2026-10-01", amount: "1", note: NOTE }),
    });
    expect(post.status()).toBe(403);
    const put = await page.request.put(`/api/expenses/${expenseId}`, {
      multipart: form({ type: "MANAGEMENT", date: "2026-10-01", amount: "1", note: NOTE }),
    });
    expect(put.status()).toBe(403);
    expect(await deniedCount(uid, "route:expenses.create")).toBe(createDenied + 1);
    expect(await deniedCount(uid, "route:expenses.update")).toBe(updateDenied + 1);

    const amount = await one<{ amount: string }>(
      `SELECT amount::text FROM "Expense" WHERE id = $1`,
      [expenseId],
    );
    expect(amount.amount).toBe("500.00");
    await context.close();
  });
}

test("another company's asset and expense IDs are refused and logged", async ({
  browser,
  baseURL,
}) => {
  const otherAsset = await assetId("B-BLD-001");
  const managerB = await as(browser, baseURL!, "manager", "b");
  const made = await managerB.page.request.post(`/api/assets/${otherAsset}/expenses`, {
    multipart: form({
      type: "INSURANCE_GOVERNMENT",
      date: "2026-09-01",
      amount: "800",
      note: NOTE,
    }),
  });
  expect(made.status()).toBe(201);
  const otherExpense = (await made.json()).expense.id as string;
  await managerB.context.close();

  for (const role of ["manager", "finance"] as const) {
    const { context, page } = await as(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "route:expenses.create");
    const post = await page.request.post(`/api/assets/${otherAsset}/expenses`, {
      multipart: form({ type: "UTILITIES", date: "2026-09-01", amount: "1", note: NOTE }),
    });
    expect(post.status()).toBe(403);
    expect(await deniedCount(uid, "route:expenses.create")).toBe(before + 1);

    const beforeUpdate = await deniedCount(uid, "route:expenses.update");
    const put = await page.request.put(`/api/expenses/${otherExpense}`, {
      multipart: form({ type: "UTILITIES", date: "2026-09-01", amount: "1", note: NOTE }),
    });
    expect(put.status()).toBe(403);
    expect(await deniedCount(uid, "route:expenses.update")).toBe(beforeUpdate + 1);
    await context.close();
  }

  const amount = await one<{ amount: string }>(`SELECT amount::text FROM "Expense" WHERE id = $1`, [
    otherExpense,
  ]);
  expect(amount.amount).toBe("800.00");
});

test("the owner sees the expenses and receipts; agents and reviewers do not", async ({
  browser,
  baseURL,
}) => {
  const id = await assetId("A-BLD-001");
  const manager = await as(browser, baseURL!, "manager");
  const made = await manager.page.request.post(`/api/assets/${id}/expenses`, {
    multipart: form(
      { type: "MAINTENANCE", date: "2026-08-15", amount: "300", note: `${NOTE} owner view` },
      { name: "receipt.pdf", buffer: PDF },
    ),
  });
  expect(made.status()).toBe(201);
  await manager.context.close();
  const receipt = await one<{ id: string }>(
    `SELECT a.id FROM "Attachment" a JOIN "Expense" e ON e.id = a."expenseId" WHERE e.note = $1`,
    [`${NOTE} owner view`],
  );

  const owner = await as(browser, baseURL!, "owner");
  await owner.page.goto(`/assets/${id}`);
  const row = owner.page.getByTestId("expense-row").filter({ hasText: `${NOTE} owner view` });
  await expect(row).toHaveCount(1);
  await expect(owner.page.getByTestId("expense-form")).toHaveCount(0);
  await expect(row.getByTestId("expense-edit")).toHaveCount(0);
  expect((await owner.page.request.get(`/api/attachments/${receipt.id}`)).status()).toBe(200);
  // Receipts are listed with their expense, not among the general files.
  await expect(
    owner.page.locator('[data-testid="attachment-row"][data-kind="RECEIPT"]'),
  ).toHaveCount(0);
  await owner.context.close();

  for (const role of ["agent", "reviewer"] as const) {
    const { context, page } = await as(browser, baseURL!, role);
    await page.goto(`/assets/${id}`);
    await expect(page.getByTestId("page-asset")).toBeVisible();
    await expect(page.getByTestId("expenses-section")).toHaveCount(0);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "route:attachments.get");
    expect((await page.request.get(`/api/attachments/${receipt.id}`)).status()).toBe(403);
    expect(await deniedCount(uid, "route:attachments.get")).toBe(before + 1);
    await context.close();
  }
});

test("the last-12-months total adds only expenses inside the window", async ({
  browser,
  baseURL,
}) => {
  const id = await assetId("A-WHS-001");
  const { context, page } = await as(browser, baseURL!, "finance");
  const existing = await one<{ sum: string | null }>(
    `SELECT sum(amount)::text AS sum FROM "Expense" WHERE "assetId" = $1 AND date > (now() AT TIME ZONE 'Asia/Riyadh')::date - interval '12 months'`,
    [id],
  );
  const base = Math.round(Number(existing.sum ?? 0) * 100);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
  const [y, m, d] = today.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  const lastYear = `${y - 1}-${pad(m)}-${pad(d)}`;
  for (const [date, amount] of [
    [today, "100.10"],
    [lastYear, "999.00"],
  ]) {
    const res = await page.request.post(`/api/assets/${id}/expenses`, {
      multipart: form({ type: "UTILITIES", date, amount, note: NOTE }),
    });
    expect(res.status()).toBe(201);
  }
  await page.goto(`/assets/${id}`);
  // Exactly twelve months ago is outside the window; today is inside.
  await expect(page.getByTestId("expenses-total")).toHaveAttribute(
    "data-halalas",
    String(base + 10010),
  );
  await context.close();
});
