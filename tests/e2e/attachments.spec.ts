import { readFile } from "node:fs/promises";
import path from "node:path";
import { E2E_STORAGE_DIR } from "../../playwright.config";
import type { Browser } from "@playwright/test";
import {
  assetId,
  deniedCount,
  email,
  expect,
  freshIp,
  one,
  signIn,
  test,
  userId,
  type RoleKey,
} from "../support/e2e";
import { FAKE_IMAGE, PDF, PNG } from "../support/files";

/**
 * FR-03: deed and photos attached to an asset, recorded with uploader, time and
 * checksum, limited in size and type, and served only through a checked route.
 */

/** A signed-in page for one role, from its own client address (sign-in is rate limited). */
async function pageAs(browser: Browser, baseURL: string, role: RoleKey) {
  const ctx = await browser.newContext({
    baseURL,
    locale: "ar-SA",
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await ctx.newPage();
  await signIn(page, email(role));
  return page;
}

const upload = (kind: string, name: string, mimeType: string, buffer: Buffer) => ({
  multipart: { kind, file: { name, mimeType, buffer } },
});

test("an agent attaches a deed and a photo; both show on the asset page", async ({ page }) => {
  await signIn(page, email("agent"));
  const id = await assetId("A-BLD-001");
  const statusOf = async () =>
    (await one<{ reviewStatus: string }>(`SELECT "reviewStatus" FROM "Asset" WHERE id = $1`, [id]))
      .reviewStatus;
  const statusBefore = await statusOf();
  await page.goto(`/assets/${id}`);

  const form = page.getByTestId("upload-form");
  await form.locator('select[name="kind"]').selectOption("DEED");
  await form
    .locator('input[name="file"]')
    .setInputFiles({ name: "صك-تجريبي.pdf", mimeType: "application/pdf", buffer: PDF });
  await page.getByTestId("upload-submit").click();
  await expect(page.locator('[data-testid="attachment-row"][data-kind="DEED"]')).toHaveCount(1);

  await form.locator('select[name="kind"]').selectOption("PHOTO");
  await form
    .locator('input[name="file"]')
    .setInputFiles({ name: "front.png", mimeType: "image/png", buffer: PNG });
  await page.getByTestId("upload-submit").click();
  await expect(page.getByTestId("photo-thumb")).toHaveCount(1);
  await expect(page.getByTestId("attachment-name")).toHaveText(["front.png", "صك-تجريبي.pdf"]);

  // Recorded with uploader, size and checksum; the file on disk matches.
  const row = await one<{
    storageKey: string;
    uploadedById: string;
    checksumSha256: string;
    sizeBytes: number;
    mimeType: string;
  }>(
    `SELECT "storageKey", "uploadedById", "checksumSha256", "sizeBytes", "mimeType" FROM "Attachment" WHERE "assetId" = $1 AND kind = 'DEED'`,
    [id],
  );
  expect(row.uploadedById).toBe(await userId(email("agent")));
  expect(row.mimeType).toBe("application/pdf");
  expect(row.sizeBytes).toBe(PDF.length);
  expect(row.storageKey).toMatch(new RegExp(`^org/[^/]+/assets/${id}/[0-9a-f-]+\\.pdf$`));
  const onDisk = await readFile(path.join(E2E_STORAGE_DIR, row.storageKey));
  expect(onDisk.equals(PDF)).toBe(true);

  // Decided rule: uploading a file does not change the asset's review status.
  expect(await statusOf()).toBe(statusBefore);

  // Served back through the checked route, with safe headers.
  const res = await page.request.get(
    `/api/attachments/${await attachmentId(id, "DEED")}?download=1`,
  );
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("application/pdf");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["content-disposition"]).toMatch(/^attachment; filename\*=UTF-8''/);
  expect(Buffer.from(await res.body()).equals(PDF)).toBe(true);
});

async function attachmentId(asset: string, kind: string) {
  return (
    await one<{ id: string }>(
      `SELECT id FROM "Attachment" WHERE "assetId" = $1 AND kind = $2 LIMIT 1`,
      [asset, kind],
    )
  ).id;
}

test("files are checked by content and size", async ({ page }) => {
  await signIn(page, email("manager"));
  const id = await assetId("A-LND-001");
  const url = `/api/assets/${id}/attachments`;

  let res = await page.request.post(url, upload("PHOTO", "holiday.png", "image/png", FAKE_IMAGE));
  expect(res.status()).toBe(415);
  res = await page.request.post(url, upload("LEASE", "x.pdf", "application/pdf", PDF));
  expect(res.status()).toBe(400);
  res = await page.request.post(
    url,
    upload(
      "DEED",
      "big.pdf",
      "application/pdf",
      Buffer.concat([PDF, Buffer.alloc(16 * 1024 * 1024)]),
    ),
  );
  expect(res.status()).toBe(413);
  expect(
    Number(
      (await one<{ n: string }>(`SELECT count(*) n FROM "Attachment" WHERE "assetId" = $1`, [id]))
        .n,
    ),
  ).toBe(0);

  // The same refusal shows in the page in Arabic.
  await page.goto(`/assets/${id}`);
  await page
    .getByTestId("upload-form")
    .locator('input[name="file"]')
    .setInputFiles({ name: "holiday.png", mimeType: "image/png", buffer: FAKE_IMAGE });
  await page.getByTestId("upload-submit").click();
  await expect(page.getByTestId("upload-error")).toContainText("نوع الملف غير مقبول");
});

test("roles without edit rights cannot upload; read-only roles see the files", async ({
  browser,
  baseURL,
}) => {
  const id = await assetId("A-BLD-001");
  const deed = await attachmentId(id, "DEED"); // uploaded in the first test
  const readStatus = { reviewer: 200, finance: 200, owner: 200, admin: 403 } as const;

  for (const role of ["reviewer", "finance", "owner", "admin"] as const) {
    const page = await pageAs(browser, baseURL!, role);
    const uid = await userId(email(role));
    const before = await deniedCount(uid, "route:attachments.upload");
    const res = await page.request.post(
      `/api/assets/${id}/attachments`,
      upload("PHOTO", "p.png", "image/png", PNG),
    );
    expect(res.status(), role).toBe(403);
    expect(await deniedCount(uid, "route:attachments.upload")).toBe(before + 1);
    expect((await page.request.get(`/api/attachments/${deed}`)).status(), role).toBe(
      readStatus[role],
    );

    if (role === "finance") {
      await page.goto(`/assets/${id}`);
      await expect(page.getByTestId("attachment-row")).not.toHaveCount(0);
      await expect(page.getByTestId("upload-form")).toHaveCount(0);
    }
    await page.context().close();
  }
});

test("another organization's files and assets are out of reach", async ({ page }) => {
  // Organization B's manager uploads to their own asset.
  await signIn(page, email("manager", "b"));
  const bAsset = await assetId("B-BLD-001");
  const res = await page.request.post(
    `/api/assets/${bAsset}/attachments`,
    upload("DEED", "b.pdf", "application/pdf", PDF),
  );
  expect(res.status()).toBe(201);
  const bFile = ((await res.json()) as { attachment: { id: string } }).attachment.id;

  await page.context().clearCookies();
  await signIn(page, email("manager"));
  const uid = await userId(email("manager"));
  expect((await page.request.get(`/api/attachments/${bFile}`)).status()).toBe(403);
  expect((await page.request.get(`/api/attachments/${bFile}?download=1`)).status()).toBe(403);
  const before = await deniedCount(uid, "route:attachments.upload");
  const up = await page.request.post(
    `/api/assets/${bAsset}/attachments`,
    upload("PHOTO", "x.png", "image/png", PNG),
  );
  expect(up.status()).toBe(403);
  expect(await deniedCount(uid, "route:attachments.upload")).toBe(before + 1);
  expect(
    Number(
      (
        await one<{ n: string }>(`SELECT count(*) n FROM "Attachment" WHERE "assetId" = $1`, [
          bAsset,
        ])
      ).n,
    ),
  ).toBe(1);
});

test("an agent cannot reach files of an asset not assigned to them", async ({ page }) => {
  await signIn(page, email("manager"));
  const warehouse = await assetId("A-WHS-001");
  const res = await page.request.post(
    `/api/assets/${warehouse}/attachments`,
    upload("PHOTO", "w.png", "image/png", PNG),
  );
  expect(res.status()).toBe(201);
  const file = ((await res.json()) as { attachment: { id: string } }).attachment.id;

  await page.context().clearCookies();
  await signIn(page, email("agent"));
  expect((await page.request.get(`/api/attachments/${file}`)).status()).toBe(403);
  expect(
    (
      await page.request.post(
        `/api/assets/${warehouse}/attachments`,
        upload("PHOTO", "w.png", "image/png", PNG),
      )
    ).status(),
  ).toBe(403);
});

test("signed-out visitors get 401", async ({ playwright, baseURL }) => {
  const anon = await playwright.request.newContext({ baseURL });
  const id = await assetId("A-BLD-001");
  expect(
    (
      await anon.post(`/api/assets/${id}/attachments`, upload("PHOTO", "p.png", "image/png", PNG))
    ).status(),
  ).toBe(401);
  expect((await anon.get(`/api/attachments/${await attachmentId(id, "DEED")}`)).status()).toBe(401);
  await anon.dispose();
});
