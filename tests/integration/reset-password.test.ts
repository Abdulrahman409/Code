import { verifyPassword } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import { createAdmin } from "@/lib/admin/create-admin";
import { resetPasswordByEmail } from "@/lib/admin/reset-password";
import { rootDb } from "@/lib/db/client";

describe("reset password command", () => {
  it("gives a new one-time password, signs the user out and logs the reset", async () => {
    const admin = await createAdmin(rootDb, {
      organization: "جهة لاختبار إعادة التعيين",
      email: "reset.admin@example.test",
      name: "مسؤول",
    });
    await rootDb.user.update({ where: { id: admin.userId }, data: { mustChangePassword: false } });
    await rootDb.session.create({
      data: {
        userId: admin.userId,
        token: "reset-test-session",
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });

    const result = await resetPasswordByEmail(rootDb, "  Reset.Admin@Example.test ");
    expect(result.email).toBe("reset.admin@example.test");
    expect(result.tempPassword).toMatch(/^[A-Za-z2-9]{14}$/);
    expect(result.tempPassword).not.toBe(admin.tempPassword);

    const account = await rootDb.account.findFirstOrThrow({ where: { userId: admin.userId } });
    expect(await verifyPassword({ hash: account.password!, password: result.tempPassword })).toBe(
      true,
    );
    expect(await verifyPassword({ hash: account.password!, password: admin.tempPassword })).toBe(
      false,
    );
    expect(await rootDb.session.count({ where: { userId: admin.userId } })).toBe(0);
    const user = await rootDb.user.findUniqueOrThrow({ where: { id: admin.userId } });
    expect(user.mustChangePassword).toBe(true);
    const audit = await rootDb.auditLog.findFirst({
      where: { entity: "User", entityId: admin.userId, action: "PASSWORD_RESET" },
    });
    expect(audit?.organizationId).toBe(admin.organizationId);
  });

  it("refuses an unknown email", async () => {
    await expect(resetPasswordByEmail(rootDb, "nobody@example.test")).rejects.toThrow(
      "No user has this email.",
    );
  });
});
