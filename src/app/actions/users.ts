"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hashPassword } from "@/lib/auth";
import { deny, protectedAction } from "@/lib/authz/guard";
import { assertEmailFree } from "@/lib/admin/email-free";
import { writeAudit } from "@/lib/db/audit";
import { rootDb } from "@/lib/db/client";
import { generateTempPassword } from "@/lib/temp-password";
import { STAFF_ROLES } from "@/lib/users/roles";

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

/**
 * Admin adds a user (pilot preparation): a one-time password the user must
 * change at the first sign-in, passed on in person (no email or SMS). An agent
 * also gets the agent record they act as, under the same name.
 */
export const addUserAction = protectedAction(
  "addUser",
  "users:manage",
  z.object({
    name: z.string().trim().min(1, "err.required").max(120, "err.tooLong"),
    email: z.string().trim().toLowerCase().email("err.email").max(200, "err.tooLong"),
    role: z.enum(STAFF_ROLES, { message: "err.required" }),
  }),
  async ({ user, db, input }) => {
    await assertEmailFree(input.email, user.organizationId);
    const agent =
      input.role === "AGENT"
        ? await db.agent.create({
            data: {
              organizationId: user.organizationId,
              name: input.name,
              contactEmail: input.email,
            },
            select: { id: true },
          })
        : null;
    const password = generateTempPassword();
    const hash = await hashPassword(password);
    let createdId: string | null = null;
    try {
      const created = await db.user.create({
        data: {
          organizationId: user.organizationId,
          name: input.name,
          email: input.email,
          emailVerified: true,
          role: input.role,
          agentId: agent?.id ?? null,
          mustChangePassword: true,
        },
        select: { id: true },
      });
      createdId = created.id;
      // Authentication tables are not reachable through the scoped client.
      await rootDb.account.create({
        data: {
          userId: created.id,
          accountId: created.id,
          providerId: "credential",
          password: hash,
        },
      });
    } catch (err) {
      // Nothing half made is left: neither a user who cannot sign in nor an
      // agent record with no user behind it.
      if (createdId) await rootDb.user.delete({ where: { id: createdId } });
      if (agent) await db.agent.delete({ where: { id: agent.id } });
      throw err;
    }
    revalidatePath("/admin/users");
    revalidatePath("/settings/setup");
    return { password, email: input.email };
  },
);

/**
 * Admin stops or restores a user's sign-in. Users are never deleted, so their
 * records and the audit log keep their name. A stopped user is signed out
 * everywhere at once. The admin cannot stop their own sign-in.
 */
export const setUserActiveAction = protectedAction(
  "setUserActive",
  "users:manage",
  z.object({ userId: z.string().min(1), active: z.enum(["true", "false"]) }),
  async ({ user, db, input }) => {
    const target = await db.user.findFirst({ where: { id: input.userId }, select: { id: true } });
    if (!target || target.id === user.userId) deny();
    const active = input.active === "true";
    await db.user.update({ where: { id: target.id }, data: { active } });
    if (!active) await rootDb.session.deleteMany({ where: { userId: target.id } });
    revalidatePath("/admin/users");
    revalidatePath("/settings/setup");
    return { active };
  },
);
