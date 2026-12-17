import { randomUUID } from "node:crypto";
import { assetId, email, expect, one, pool, signIn, test } from "../support/e2e";
import { PNG } from "../support/files";

/**
 * Purchase price (after-pilot item 2 step 2): an optional field on every
 * asset type, entered on the asset form and reviewed like the other fields.
 * A phone entry, which does not carry it, keeps the value already saved.
 */

type Saved = { purchasePrice: string | null; reviewStatus: string; district: string | null };
const saved = new Map<string, Saved>();

test.beforeAll(async () => {
  for (const code of ["A-WHS-001", "A-LND-001"]) {
    const row = await one<Saved>(
      `SELECT "purchasePrice"::text AS "purchasePrice", "reviewStatus", district FROM "Asset" WHERE code = $1`,
      [code],
    );
    saved.set(code, row);
  }
});

test.afterAll(async () => {
  for (const [code, row] of saved) {
    await pool.query(
      `UPDATE "Asset" SET "purchasePrice" = $2, "reviewStatus" = $3::"ReviewStatus", district = $4 WHERE code = $1`,
      [code, row.purchasePrice, row.reviewStatus, row.district],
    );
  }
});

test("the manager enters a purchase price; it shows on the asset and in the change history", async ({
  page,
}) => {
  await signIn(page, email("manager"));
  const id = await assetId("A-WHS-001");
  await page.goto(`/assets/${id}/edit`);
  await page.locator('input[name="purchasePrice"]').fill("2400000");
  await page.getByTestId("asset-save").click();
  await page.waitForURL(`**/assets/${id}`);
  await expect(page.getByTestId("purchase-price")).toHaveText("2,400,000.00 ريال");

  const row = await one<{ purchasePrice: string }>(
    `SELECT "purchasePrice"::text AS "purchasePrice" FROM "Asset" WHERE id = $1`,
    [id],
  );
  expect(row.purchasePrice).toBe("2400000.00");
  const audit = await one<{ after: Record<string, unknown> }>(
    `SELECT after FROM "AuditLog" WHERE entity = 'Asset' AND "entityId" = $1 AND action = 'UPDATE' ORDER BY "createdAt" DESC LIMIT 1`,
    [id],
  );
  expect(String(audit.after.purchasePrice)).toMatch(/^2400000(\.0+)?$/);

  // The history page names the field with the form's label.
  await page.goto(`/assets/${id}/history`);
  await expect(page.getByText("سعر الشراء (ريال)").first()).toBeVisible();

  // A bad amount is refused with a field error.
  await page.goto(`/assets/${id}/edit`);
  await page.locator('input[name="purchasePrice"]').fill("كثير");
  await page.getByTestId("asset-save").click();
  await expect(page.locator('input[name="purchasePrice"]')).toHaveAttribute("aria-invalid", "true");
});

test("a phone entry keeps the purchase price already saved", async ({ page }) => {
  const id = await assetId("A-LND-001");
  await pool.query(
    `UPDATE "Asset" SET "purchasePrice" = 900000, "reviewStatus" = 'DRAFT' WHERE id = $1`,
    [id],
  );
  await signIn(page, email("agent"));
  const res = await page.request.post("/api/intake", {
    multipart: {
      entry: JSON.stringify({
        clientRequestId: randomUUID(),
        assetId: id,
        newAsset: null,
        values: { district: "الملقا" },
      }),
      kind: "PHOTO",
      file: { name: "site.png", mimeType: "image/png", buffer: PNG },
    },
  });
  expect(res.status()).toBe(201);
  const row = await one<{ purchasePrice: string; district: string }>(
    `SELECT "purchasePrice"::text AS "purchasePrice", district FROM "Asset" WHERE id = $1`,
    [id],
  );
  expect(row).toEqual({ purchasePrice: "900000.00", district: "الملقا" });
});
