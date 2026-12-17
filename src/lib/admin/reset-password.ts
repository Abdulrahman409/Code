import { hashPassword } from "better-auth/crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { generateTempPassword } from "@/lib/temp-password";

/**
 * Gives a user a new one-time password from the server's command line, for
 * when nobody can sign in to reset it on the users page (for example the only
 * admin has lost their password). Signs the user out everywhere; the new
 * password must be changed at the next sign-in. Takes the root client.
 */
export async function resetPasswordByEmail(db: PrismaClient, rawEmail: string) {
  const email = rawEmail.trim().toLowerCase();
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, organizationId: true },
  });
  if (!user) throw new Error("No user has this email.");
  const tempPassword = generateTempPassword();
  const hash = await hashPassword(tempPassword);
  await db.$transaction(async (tx) => {
    const updated = await tx.account.updateMany({
      where: { userId: user.id, providerId: "credential" },
      data: { password: hash },
    });
    if (updated.count === 0) {
      await tx.account.create({
        data: { userId: user.id, accountId: user.id, providerId: "credential", password: hash },
      });
    }
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.user.update({ where: { id: user.id }, data: { mustChangePassword: true } });
    await tx.auditLog.create({
      data: {
        organizationId: user.organizationId,
        userId: null, // run from the server command line, not by a signed-in user
        action: "PASSWORD_RESET",
        entity: "User",
        entityId: user.id,
        after: { source: "reset-password command" },
      },
    });
  });
  return { email, tempPassword };
}
