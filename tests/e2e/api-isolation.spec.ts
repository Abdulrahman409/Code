import { assetId, email, expect, ROLE_KEYS, signIn, test, type RoleKey } from "../support/e2e";

/**
 * Route handlers called directly, outside the UI: with the wrong role and
 * with another organization's IDs. Every such call must answer 403.
 */

const CAN_READ_ALL: RoleKey[] = ["owner", "manager", "finance"];
const CAN_WRITE_BUILDING: RoleKey[] = ["manager", "agent"];

test("unauthenticated calls answer 401", async ({ request }) => {
  expect((await request.get("/api/assets")).status()).toBe(401);
  expect((await request.get("/api/admin/users")).status()).toBe(401);
});

for (const role of ROLE_KEYS) {
  test(`${role}: API access follows role and organization`, async ({ page }) => {
    await signIn(page, email(role));
    const api = page.request;
    const bBuilding = await assetId("B-BLD-001");
    const aBuilding = await assetId("A-BLD-001");
    const aWarehouse = await assetId("A-WHS-001");

    // Another organization's asset: always 403, for reading and writing.
    expect((await api.get(`/api/assets/${bBuilding}`)).status()).toBe(403);
    expect(
      (
        await api.patch(`/api/assets/${bBuilding}`, { data: { technicalCondition: "POOR" } })
      ).status(),
    ).toBe(403);

    // An ID that does not exist answers the same as one that is not yours.
    expect((await api.get(`/api/assets/does-not-exist`)).status()).toBe(403);

    // List: never another organization's assets.
    const list = await api.get("/api/assets");
    if (role === "admin") {
      expect(list.status()).toBe(403);
    } else {
      expect(list.status()).toBe(200);
      const codes = ((await list.json()).assets as { code: string }[]).map((a) => a.code);
      expect(codes.every((c) => c.startsWith("A-"))).toBe(true);
    }

    // Unassigned warehouse: only org-wide roles can read it.
    expect((await api.get(`/api/assets/${aWarehouse}`)).status()).toBe(
      CAN_READ_ALL.includes(role) ? 200 : 403,
    );

    // Writing: only portfolio manager and the assigned agent.
    expect(
      (
        await api.patch(`/api/assets/${aBuilding}`, { data: { technicalCondition: "FAIR" } })
      ).status(),
    ).toBe(CAN_WRITE_BUILDING.includes(role) ? 200 : 403);

    // Only the fixed scale is accepted (decided 15 December 2026).
    if (CAN_WRITE_BUILDING.includes(role)) {
      const bad = await api.patch(`/api/assets/${aBuilding}`, {
        data: { technicalCondition: "needs work" },
      });
      expect(bad.status()).toBe(400);
    }

    // User administration: admin only, and only their own organization.
    const users = await api.get("/api/admin/users");
    expect(users.status()).toBe(role === "admin" ? 200 : 403);
    if (role === "admin") {
      const emails = ((await users.json()).users as { email: string }[]).map((u) => u.email);
      expect(emails.length).toBe(6);
      expect(emails.every((e) => e.endsWith(".a@example.test"))).toBe(true);
    }
  });
}

test("the other organization's data never changed", async () => {
  const { one } = await import("../support/e2e");
  const row = await one<{ n: string }>(
    `SELECT count(*) AS n FROM "Asset" WHERE code LIKE 'B-%' AND "technicalCondition" IS NOT NULL`,
  );
  expect(Number(row.n)).toBe(0);
});

test("an edit through the API returns the asset to draft and keeps the last approval date", async ({
  page,
}) => {
  const { one } = await import("../support/e2e");
  await signIn(page, email("manager"));
  const id = await assetId("A-LND-001");
  const res = await page.request.patch(`/api/assets/${id}`, {
    data: { technicalCondition: "GOOD" },
  });
  expect(res.status()).toBe(200);
  const row = await one<{ reviewStatus: string; approvedAt: Date | null }>(
    `SELECT "reviewStatus", "approvedAt" FROM "Asset" WHERE id = $1`,
    [id],
  );
  // The approval date stays: the review screen lists changes made since then.
  expect(row.reviewStatus).toBe("DRAFT");
  expect(row.approvedAt).not.toBeNull();
});
