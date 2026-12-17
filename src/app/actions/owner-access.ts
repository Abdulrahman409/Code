"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hashPassword } from "@/lib/auth";
import { deny, protectedAction } from "@/lib/authz/guard";
import { InputError } from "@/lib/authz/types";
import { writeAudit } from "@/lib/db/audit";
import { rootDb } from "@/lib/db/client";
import type { ScopedDb } from "@/lib/db/scoped";
import { generateTempPassword } from "@/lib/temp-password";

/**
 * Owner access (after-pilot item 4, decided 17 December 2026): the portfolio
 * manager gives an owner a sign-in with a one-time temporary password, which
 * the owner must change at the first sign-in. No email or SMS is sent; the
 * manager passes the password on.
 */

/** An owner sign-in in the manager's organization, or access denied. */
async function ownerUser(db: ScopedDb, userId: string) {
  const target = await db.user.findFirst({
    where: { id: userId, role: "OWNER" },
    select: { id: true },
  });
  if (!target) deny();
  return target;
}

export const grantOwnerAccessAction = protectedAction(
  "grantOwnerAccess",
  "owner:manage",
  z.object({
    ownerId: z.string().min(1),
    name: z.string().trim().min(1, "err.required").max(120, "err.tooLong"),
    email: z.string().trim().toLowerCase().email("err.email").max(200, "err.tooLong"),
  }),
  async ({ user, db, input }) => {
    // Scoped lookup: an owner from another organization is not found.
    const owner = await db.owner.findFirst({ where: { id: input.ownerId }, select: { id: true } });
    if (!owner) deny();
    // Email addresses are unique across the whole server.
    if (await rootDb.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
      throw new InputError({ email: "emailTaken" });
    }

    const password = generateTempPassword();
    const hash = await hashPassword(password);
    const created = await db.user.create({
      data: {
        organizationId: user.organizationId,
        name: input.name,
        email: input.email,
        emailVerified: true,
        role: "OWNER",
        ownerId: owner.id,
        mustChangePassword: true,
      },
      select: { id: true },
    });
    try {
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
      await rootDb.user.delete({ where: { id: created.id } });
      throw err;
    }
    revalidatePath(`/owners/${owner.id}/access`);
    revalidatePath("/owners");
    return { password, email: input.email };
  },
);

export const resetOwnerPasswordAction = protectedAction(
  "resetOwnerPassword",
  "owner:manage",
  z.object({ userId: z.string().min(1) }),
  async ({ user, db, input }) => {
    const target = await ownerUser(db, input.userId);
    const password = generateTempPassword();
    const hash = await hashPassword(password);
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
    return { password };
  },
);

export const setOwnerAccessAction = protectedAction(
  "setOwnerAccess",
  "owner:manage",
  z.object({ userId: z.string().min(1), active: z.enum(["true", "false"]) }),
  async ({ db, input }) => {
    const target = await ownerUser(db, input.userId);
    const active = input.active === "true";
    const updated = await db.user.update({
      where: { id: target.id },
      data: { active },
      select: { ownerId: true },
    });
    // A stopped owner is signed out everywhere at once.
    if (!active) await rootDb.session.deleteMany({ where: { userId: target.id } });
    if (updated.ownerId) revalidatePath(`/owners/${updated.ownerId}/access`);
    revalidatePath("/owners");
    return { active };
  },
);
