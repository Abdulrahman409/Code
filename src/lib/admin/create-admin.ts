import { hashPassword } from "better-auth/crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import { generateTempPassword } from "@/lib/temp-password";
import { startingThresholds } from "@/lib/compare/thresholds";
import { startingScenarioSettings } from "@/lib/scenarios/settings";

export type CreateAdminInput = { organization: string; email: string; name: string };
export type CreateAdminResult = {
  organizationId: string;
  organizationCreated: boolean;
  userId: string;
  tempPassword: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Creates an administrator, and the organization if no organization has that
 * name yet. The password is a one-time password that must be changed at the
 * first sign-in. Used by scripts/create-admin.ts on a fresh server.
 * Takes the root client: it runs before any user exists.
 */
export async function createAdmin(
  db: PrismaClient,
  input: CreateAdminInput,
): Promise<CreateAdminResult> {
  const organization = input.organization.trim();
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!organization || !name) throw new Error("Organization and name are required.");
  if (!EMAIL.test(email)) throw new Error("The email address is not valid.");
  if (await db.user.findUnique({ where: { email }, select: { id: true } })) {
    throw new Error("A user with this email already exists.");
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  return db.$transaction(async (tx) => {
    const matches = await tx.organization.findMany({
      where: { name: organization },
      select: { id: true },
    });
    if (matches.length > 1) throw new Error("More than one organization has this name.");
    let org = matches[0];
    if (!org) {
      org = await tx.organization.create({ data: { name: organization } });
      // A new company starts with the agreed decline alert thresholds (item 6).
      await tx.declineThreshold.createMany({ data: startingThresholds(org.id) });
      // And with the agreed scenario settings (item 7).
      await tx.scenarioSetting.createMany({ data: startingScenarioSettings(org.id) });
    }

    const user = await tx.user.create({
      data: {
        name,
        email,
        emailVerified: true,
        organizationId: org.id,
        role: "ADMIN",
        mustChangePassword: true,
      },
    });
    await tx.account.create({
      data: {
        userId: user.id,
        accountId: user.id,
        providerId: "credential",
        password: passwordHash,
      },
    });
    await tx.auditLog.create({
      data: {
        organizationId: org.id,
        userId: null, // made from the server command line, not by a signed-in user
        action: "CREATE",
        entity: "User",
        entityId: user.id,
        after: { role: "ADMIN", source: "create-admin command", organizationCreated: !matches[0] },
      },
    });
    return {
      organizationId: org.id,
      organizationCreated: !matches[0],
      userId: user.id,
      tempPassword,
    };
  });
}
