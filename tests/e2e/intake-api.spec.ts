import { randomUUID } from "node:crypto";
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
import { PNG } from "../support/files";

/**
 * Phase 6, step 1: the intake route the phone form calls. Agents and the
 * portfolio manager send entries; other roles and other organizations are
 * refused and logged; sending the same entry twice keeps one.
 */

async function ownerOfA() {
  return (
    await one<{ id: string }>(
      `SELECT o.id FROM "Owner" o JOIN "Asset" a ON a."ownerId" = o.id WHERE a.code = 'A-LND-001'`,
    )
  ).id;
}

function body(entry: object) {
  return {
    entry: JSON.stringify(entry),
    kind: "PHOTO",
    file: { name: "site.png", mimeType: "image/png", buffer: PNG },
  };
}

test("an agent sends a new asset; sending it again keeps one entry", async ({ page }) => {
  await signIn(page, email("agent"));
  const clientRequestId = randomUUID();
  const entry = {
    clientRequestId,
    assetId: null,
    newAsset: { ownerId: await ownerOfA(), type: "LAND" },
    values: {
      code: `E2E-INT-${clientRequestId.slice(0, 8)}`,
      city: "riyadh",
      district: "النرجس",
    },
  };
  const first = await page.request.post("/api/intake", { multipart: body(entry) });
  expect(first.status()).toBe(201);
  const created = await first.json();
  expect(created.review).toBe(true);
  const again = await page.request.post("/api/intake", { multipart: body(entry) });
  expect(again.status()).toBe(200);
  expect(await again.json()).toEqual(created);

  const row = await one<{ n: string; status: string; files: string }>(
    `SELECT count(*) OVER () AS n, a."reviewStatus" AS status,
       (SELECT count(*) FROM "Attachment" f WHERE f."assetId" = a.id) AS files
     FROM "Submission" s JOIN "Asset" a ON a.id = s."assetId"
     WHERE s."clientRequestId" = $1`,
    [clientRequestId],
  );
  expect(row).toEqual({ n: "1", status: "PENDING", files: "1" });
});

test("photos alone on an approved asset: the phone is told nothing went to review", async ({
  page,
}) => {
  const id = await assetId("A-LND-001");
  const before = await one<{ s: string }>(
    `SELECT "reviewStatus"::text AS s FROM "Asset" WHERE id = $1`,
    [id],
  );
  await pool.query(`UPDATE "Asset" SET "reviewStatus" = 'APPROVED' WHERE id = $1`, [id]);
  try {
    await signIn(page, email("agent"));
    const entry = { clientRequestId: randomUUID(), assetId: id, newAsset: null, values: {} };
    const first = await page.request.post("/api/intake", { multipart: body(entry) });
    expect(first.status()).toBe(201);
    expect((await first.json()).review).toBe(false);
    const again = await page.request.post("/api/intake", { multipart: body(entry) });
    expect(again.status()).toBe(200);
    expect((await again.json()).review).toBe(false);
    const after = await one<{ s: string }>(
      `SELECT "reviewStatus"::text AS s FROM "Asset" WHERE id = $1`,
      [id],
    );
    expect(after.s).toBe("APPROVED");
  } finally {
    await pool.query(`UPDATE "Asset" SET "reviewStatus" = $2::"ReviewStatus" WHERE id = $1`, [
      id,
      before.s,
    ]);
  }
});

test("a try that stopped half way is finished by the next one, with no file lost", async ({
  page,
}) => {
  await signIn(page, email("agent"));
  const clientRequestId = randomUUID();
  const entry = {
    clientRequestId,
    assetId: null,
    newAsset: { ownerId: await ownerOfA(), type: "LAND" },
    values: { code: `E2E-INT-${clientRequestId.slice(0, 8)}`, city: "riyadh", district: "النرجس" },
  };
  const first = await page.request.post("/api/intake", { multipart: body(entry) });
  expect(first.status()).toBe(201);
  const created = await first.json();

  // As if the server had stopped after the asset and before the file was recorded.
  await pool.query(`DELETE FROM "Attachment" WHERE "submissionId" = $1`, [created.submissionId]);
  await pool.query(`UPDATE "Submission" SET "completedAt" = NULL WHERE id = $1`, [
    created.submissionId,
  ]);

  // While the first try could still be running, the phone is told to wait and keeps its copy.
  const early = await page.request.post("/api/intake", { multipart: body(entry) });
  expect(early.status()).toBe(503);

  // Later, the same entry is finished: the file is saved, and nothing is made twice.
  await pool.query(
    `UPDATE "Submission" SET "createdAt" = now() - interval '5 minutes' WHERE id = $1`,
    [created.submissionId],
  );
  const later = await page.request.post("/api/intake", { multipart: body(entry) });
  expect(later.status()).toBe(201);
  expect(await later.json()).toEqual(created);
  const row = await one<{ assets: string; files: string; done: boolean }>(
    `SELECT (SELECT count(*) FROM "Asset" WHERE code = $2) AS assets,
       (SELECT count(*) FROM "Attachment" WHERE "submissionId" = s.id) AS files,
       s."completedAt" IS NOT NULL AS done
     FROM "Submission" s WHERE s."clientRequestId" = $1`,
    [clientRequestId, entry.values.code],
  );
  expect(row).toEqual({ assets: "1", files: "1", done: true });

  const again = await page.request.post("/api/intake", { multipart: body(entry) });
  expect(again.status()).toBe(200);
});

test("bad values come back as field errors the phone can show", async ({ page }) => {
  await signIn(page, email("agent"));
  const res = await page.request.post("/api/intake", {
    multipart: body({
      clientRequestId: randomUUID(),
      assetId: null,
      newAsset: { ownerId: await ownerOfA(), type: "LAND" },
      values: { district: "x" },
    }),
  });
  expect(res.status()).toBe(400);
  expect(await res.json()).toEqual({
    error: "invalid",
    fieldErrors: { code: "required", city: "city" },
  });
});

test("other roles and another organization are refused and logged", async ({
  browser,
  baseURL,
}) => {
  const target = await assetId("A-LND-001");
  const cases: [RoleKey, "a" | "b"][] = [
    ["reviewer", "a"],
    ["finance", "a"],
    ["owner", "a"],
    ["admin", "a"],
    ["agent", "b"],
    ["manager", "b"],
  ];
  for (const [role, org] of cases) {
    const context = await browser.newContext({
      baseURL,
      extraHTTPHeaders: { "x-forwarded-for": freshIp() },
    });
    const page = await context.newPage();
    await signIn(page, email(role, org));
    const uid = await userId(email(role, org));
    const before = await deniedCount(uid, "route:intake.submit");
    const res = await page.request.post("/api/intake", {
      multipart: body({
        clientRequestId: randomUUID(),
        assetId: target,
        newAsset: null,
        values: { deedNumber: "HACK" },
      }),
    });
    expect(res.status(), `${role}.${org}`).toBe(403);
    expect(await deniedCount(uid, "route:intake.submit")).toBe(before + 1);
    await context.close();
  }
  const asset = await one<{ deedNumber: string | null }>(
    `SELECT "deedNumber" FROM "Asset" WHERE id = $1`,
    [target],
  );
  expect(asset.deedNumber).not.toBe("HACK");
});
