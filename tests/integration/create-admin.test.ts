import { verifyPassword } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import { createAdmin } from "@/lib/admin/create-admin";
import { rootDb } from "@/lib/db/client";

describe("first admin command", () => {
  it("creates the organization and an admin who must change the one-time password", async () => {
    const result = await createAdmin(rootDb, {
      organization: "  جهة تجريبية جديدة ",
      email: "First.Admin@Example.test",
      name: "مسؤول أول",
    });
    expect(result.organizationCreated).toBe(true);
    const org = await rootDb.organization.findUniqueOrThrow({
      where: { id: result.organizationId },
    });
    expect(org.name).toBe("جهة تجريبية جديدة");
    // A new company starts with the five agreed decline alert thresholds.
    const thresholds = await rootDb.declineThreshold.findMany({
      where: { organizationId: org.id },
      orderBy: { key: "asc" },
    });
    expect(thresholds.map((r) => [r.key, Number(r.value)])).toEqual([
      ["COLLECTION_RATE_POINTS", 10],
      ["OCCUPANCY_POINTS", 10],
      ["ARREARS_RISE_PERCENT", 25],
      ["ARREARS_RISE_MIN_SAR", 1000],
      ["NET_INCOME_DROP_PERCENT", 10],
    ]);
    // And with 8% a year over 5 years for scenarios.
    const scenario = await rootDb.scenarioSetting.findMany({
      where: { organizationId: org.id },
      orderBy: { key: "asc" },
    });
    expect(scenario.map((r) => [r.key, Number(r.value)])).toEqual([
      ["DISCOUNT_RATE_PERCENT", 8],
      ["HORIZON_YEARS", 5],
    ]);

    const user = await rootDb.user.findUniqueOrThrow({ where: { id: result.userId } });
    expect(user).toMatchObject({
      email: "first.admin@example.test",
      role: "ADMIN",
      mustChangePassword: true,
      organizationId: org.id,
      active: true,
    });
    const account = await rootDb.account.findFirstOrThrow({ where: { userId: user.id } });
    expect(account.password).not.toContain(result.tempPassword);
    expect(await verifyPassword({ hash: account.password!, password: result.tempPassword })).toBe(
      true,
    );

    const audit = await rootDb.auditLog.findFirst({
      where: { entity: "User", entityId: user.id, action: "CREATE" },
    });
    expect(audit?.organizationId).toBe(org.id);
  });

  it("adds a second admin to the existing organization of the same name", async () => {
    const result = await createAdmin(rootDb, {
      organization: "جهة تجريبية جديدة",
      email: "second.admin@example.test",
      name: "مسؤول ثانٍ",
    });
    expect(result.organizationCreated).toBe(false);
    expect(await rootDb.organization.count({ where: { name: "جهة تجريبية جديدة" } })).toBe(1);
  });

  it("refuses a duplicate email or an invalid one, and creates nothing", async () => {
    const before = await rootDb.organization.count();
    await expect(
      createAdmin(rootDb, {
        organization: "جهة أخرى",
        email: "first.admin@example.test",
        name: "x",
      }),
    ).rejects.toThrow(/already exists/);
    await expect(
      createAdmin(rootDb, { organization: "جهة أخرى", email: "not-an-email", name: "x" }),
    ).rejects.toThrow(/not valid/);
    expect(await rootDb.organization.count()).toBe(before);
  });
});
