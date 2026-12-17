"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hashPassword } from "@/lib/auth";
import { deny, protectedAction } from "@/lib/authz/guard";
import { writeAudit } from "@/lib/db/audit";
import { rootDb } from "@/lib/db/client";
import { generateTempPassword } from "@/lib/temp-password";

/**
 * Admin password reset: issues a temporary password, signs the user out
 * everywhere, and forces a password change at next sign-in.
 */
export const resetPasswordAction = protectedAction(
  "resetPassword",
  "users:manage",
  z.object({ userId: z.string().min(1) }),
  async ({ user, db, input }) => {
    // Scoped lookup: a user from another organization is not found.
    const target = await db.user.findFirst({ where: { id: input.userId }, select: { id: true } });
    if (!target) deny();
    // An admin changes their own password on the change-password page.
    if (target.id === user.userId) deny();

    const password = generateTempPassword();
    const hash = await hashPassword(password);
    // Authentication tables are not reachable through the scoped client.
    await rootDb.account.updateMany({
      where: { userId: target.id, providerId: "credential" },
      data: { password: hash },
    });
    await rootDb.session.deleteMany({ where: { userId: target.id } });
    await db.user.update({ where: { id: target.id }, data: { mustChangePassword: true } });
    await writeAudit({
      organizationId: user.organizationId,
      userId: user.userId,
      action: "PASSWORD_RESET",
      entity: "User",
      entityId: target.id,
    });
    revalidatePath("/admin/users");
    return { password };
  },
);
