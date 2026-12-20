import { rootDb } from "@/lib/db/client";

/**
 * What the holder of an account is shown about its recent use, so a sign-in
 * that was not theirs can be noticed: the sign-in before the current one,
 * the latest password reset, and how many times the temporary password from
 * that reset was used to sign in (the current sign-in included).
 *
 * Reads the audit log with the base client: these are the user's own
 * authentication records, like the session itself.
 */
export async function accountTrail(userId: string) {
  const mine = { entity: "User", entityId: userId } as const;
  const [signIns, reset] = await Promise.all([
    rootDb.auditLog.findMany({
      where: { ...mine, action: "SIGN_IN", userId },
      orderBy: { createdAt: "desc" },
      take: 2,
      select: { createdAt: true },
    }),
    rootDb.auditLog.findFirst({
      where: { ...mine, action: "PASSWORD_RESET" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);
  const temporaryUses = reset
    ? await rootDb.auditLog.count({
        where: {
          ...mine,
          action: "SIGN_IN",
          userId,
          createdAt: { gt: reset.createdAt },
          after: { path: ["temporaryPassword"], equals: true },
        },
      })
    : 0;
  return {
    previousSignIn: signIns[1]?.createdAt ?? null,
    resetAt: reset?.createdAt ?? null,
    temporaryUses,
  };
}
