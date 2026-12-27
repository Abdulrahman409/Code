import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { E2E_DATABASE_URL } from "../../playwright.config";

export const PASSWORD = process.env.SEED_PASSWORD ?? "Demo-Pass-2027";

export type RoleKey = "owner" | "manager" | "agent" | "reviewer" | "finance" | "admin";
export const ROLE_KEYS: RoleKey[] = ["owner", "manager", "agent", "reviewer", "finance", "admin"];

export const email = (role: RoleKey, org: "a" | "b" = "a") => `${role}.${org}@example.test`;

/** Direct database access for assertions (never used to set up access). */
export const pool = new Pool({ connectionString: E2E_DATABASE_URL });

export async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  const { rows } = await pool.query(sql, params);
  return rows[0] as T;
}

export async function assetId(code: string): Promise<string> {
  return (await one<{ id: string }>(`SELECT id FROM "Asset" WHERE code = $1`, [code])).id;
}

export async function userId(address: string): Promise<string> {
  return (await one<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [address])).id;
}

export async function deniedCount(uid: string, entity: string): Promise<number> {
  const row = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "AuditLog" WHERE "userId" = $1 AND action = 'ACCESS_DENIED' AND entity = $2`,
    [uid, entity],
  );
  return Number(row.n);
}

let ipCounter = Math.floor(Math.random() * 200);
/**
 * Each test signs in from its own client address, so the sign-in rate limit
 * (per address) does not interfere between tests. Caddy sets this header in
 * production and replaces any value sent by the client.
 */
export function freshIp() {
  ipCounter += 1;
  return `10.${Math.floor(ipCounter / 250) % 250}.${ipCounter % 250}.${Math.floor(Math.random() * 250)}`;
}

export const test = base.extend({
  context: async ({ browser, baseURL }, use) => {
    const context = await browser.newContext({
      baseURL,
      locale: "ar-SA",
      extraHTTPHeaders: { "x-forwarded-for": freshIp() },
    });
    await use(context);
    await context.close();
  },
});
export { expect };

/** Signs in through the login form. */
export async function signIn(page: Page, address: string, password = PASSWORD) {
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(address);
  await page.locator('input[name="password"]').fill(password);
  await page.getByTestId("login-submit").click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

/** Clicks a side menu link, opening its group first if the group is folded. */
export async function clickNav(page: Page, key: string) {
  const link = page.getByTestId(`nav-${key}`);
  const toggle = link
    .locator('xpath=ancestor::div[starts-with(@data-testid, "nav-group-")]')
    .getByTestId("nav-group-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await link.click();
}

/** Reads every named field of a server action form, as the browser would send it. */
export async function formFields(page: Page, selector: string): Promise<Record<string, string>> {
  return page.$$eval(`${selector} [name]`, (els) =>
    Object.fromEntries(
      els.map((el) => [
        (el as HTMLInputElement).name,
        (el as HTMLInputElement | HTMLSelectElement).value,
      ]),
    ),
  );
}

/**
 * Calls a server action directly over HTTP, as a script would, outside the UI.
 * `fields` comes from a form captured by a user who is allowed to see it.
 */
export async function postAction(
  request: APIRequestContext,
  path: string,
  fields: Record<string, string>,
  baseURL: string,
) {
  return request.post(path, { multipart: fields, headers: { Origin: baseURL } });
}

/**
 * Waits until React has taken over an element. Pages now stream in behind a
 * loading placeholder, so a test that changes a form in the browser must wait
 * for this first, or the change is overwritten when the form comes alive.
 */
export async function hydrated(page: Page, selector: string) {
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    return !!el && Object.keys(el).some((key) => key.startsWith("__reactFiber"));
  }, selector);
}
