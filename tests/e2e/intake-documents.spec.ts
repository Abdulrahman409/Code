import { readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { email, expect, one, signIn, test } from "../support/e2e";

/**
 * Phase 6 "done when", on invented documents (your decision, 16 December
 * 2026): 20 deeds and leases go through the phone form to the review queue.
 * The documents are made up and marked as test samples
 * (tests/fixtures/intake/invented-documents.md). AI reading stays off here,
 * so the agent keys the deed values by hand, as on the default path.
 */

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
test.setTimeout(180_000);

const DIR = path.join(__dirname, "../fixtures/intake");

type Key = {
  assets: { code: string; type: string; deed: string; lease: string }[];
  documents: { id: string; file: string; kind: "DEED" | "LEASE"; expect: Record<string, string> }[];
};
const key = JSON.parse(readFileSync(path.join(DIR, "invented-documents.json"), "utf8")) as Key;
const doc = (id: string) => key.documents.find((d) => d.id === id)!;
const file = (id: string) => ({
  name: doc(id).file,
  mimeType: "image/jpeg",
  buffer: readFileSync(path.join(DIR, doc(id).file)),
});

async function openIntake(page: Page) {
  await page.getByTestId("menu-open").click();
  await page.getByTestId("nav-intake").click();
  await expect(page.getByTestId("page-intake")).toBeVisible();
  await expect(page.getByTestId("context-age")).toBeVisible();
}

test("20 invented deeds and leases go through the phone form to the review queue", async ({
  page,
  browser,
  baseURL,
}) => {
  const run = randomUUID().slice(0, 6).toUpperCase();
  const codeOf = (code: string) => `${code}-${run}`;
  const owner = await one<{ id: string }>(
    `SELECT o.id FROM "Owner" o JOIN "Asset" a ON a."ownerId" = o.id WHERE a.code = 'A-LND-001'`,
  );

  await signIn(page, email("agent"));
  await openIntake(page);

  for (const asset of key.assets) {
    const deed = doc(asset.deed).expect;
    const code = codeOf(asset.code);
    await page.getByTestId("mode-new").click();
    await page.getByTestId("intake-owner").selectOption(owner.id);
    await page.getByTestId("intake-type").selectOption(asset.type);
    await page.getByTestId("intake-field-city").selectOption("riyadh");
    await page.getByTestId("intake-field-code").fill(code);
    await page.getByTestId("intake-field-deedNumber").fill(deed.deedNumber);
    await page.getByTestId("intake-field-district").fill(deed.district);
    await page.getByTestId("intake-field-areaSqm").fill(deed.areaSqm);
    await page.getByTestId("intake-file-DEED").setInputFiles(file(asset.deed));
    await page.getByTestId("intake-file-LEASE").setInputFiles(file(asset.lease));
    await expect(page.getByTestId("intake-picked")).toContainText(doc(asset.deed).file);
    await expect(page.getByTestId("intake-picked")).toContainText(doc(asset.lease).file);
    await page.getByTestId("intake-save").click();
    await expect(
      page.locator(`[data-testid="outbox-entry"][data-label="${code}"]`).first(),
    ).toHaveAttribute("data-status", "sent", { timeout: 20_000 });
  }

  // Every entry arrived once, with its deed and its lease, waiting for review.
  const totals = await one<{
    assets: string;
    pending: string;
    submissions: string;
    deeds: string;
    leases: string;
    jpeg: string;
  }>(
    `SELECT count(DISTINCT a.id) AS assets,
       count(DISTINCT a.id) FILTER (WHERE a."reviewStatus" = 'PENDING') AS pending,
       count(DISTINCT s.id) AS submissions,
       count(f.id) FILTER (WHERE f.kind = 'DEED') AS deeds,
       count(f.id) FILTER (WHERE f.kind = 'LEASE') AS leases,
       count(f.id) FILTER (WHERE f."mimeType" = 'image/jpeg') AS jpeg
     FROM "Asset" a
     JOIN "Submission" s ON s."assetId" = a.id
     LEFT JOIN "Attachment" f ON f."submissionId" = s.id
     WHERE a.code LIKE $1`,
    [`TEST-DOC-%-${run}`],
  );
  expect(totals).toEqual({
    assets: "10",
    pending: "10",
    submissions: "10",
    deeds: "10",
    leases: "10",
    jpeg: "20",
  });

  // The values the agent keyed from each deed are on the asset.
  for (const asset of key.assets) {
    const row = await one<{ deedNumber: string; district: string; area: string }>(
      `SELECT "deedNumber", district, "areaSqm"::text AS area FROM "Asset" WHERE code = $1`,
      [codeOf(asset.code)],
    );
    const deed = doc(asset.deed).expect;
    expect(row.deedNumber).toBe(deed.deedNumber);
    expect(row.district).toBe(deed.district);
    expect(Number(row.area)).toBe(Number(deed.areaSqm));
  }

  // The portfolio manager sees all ten in the review queue, each with both files.
  const context = await browser.newContext({ baseURL });
  const manager = await context.newPage();
  await signIn(manager, email("manager"));
  await manager.goto("/review");
  for (const asset of key.assets) {
    await expect(
      manager.locator(`[data-testid="review-row"][data-code="${codeOf(asset.code)}"]`),
    ).toBeVisible();
  }
  await manager
    .locator(`[data-testid="review-row"][data-code="${codeOf("TEST-DOC-07")}"]`)
    .getByTestId("review-link")
    .click();
  // The review screen shows the deed and the lease next to the values.
  const docs = manager.getByTestId("entry-document");
  await expect(docs).toHaveCount(2);
  await expect(manager.locator('[data-testid="entry-document"][data-kind="DEED"]')).toContainText(
    doc("D07").file,
  );
  await expect(manager.locator('[data-testid="entry-document"][data-kind="LEASE"]')).toContainText(
    doc("L07").file,
  );
  const shown = docs.locator("img");
  await expect(shown).toHaveCount(2);
  for (const img of await shown.all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1000);
  }
  await context.close();
});
