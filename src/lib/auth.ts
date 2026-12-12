import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { writeAudit } from "@/lib/db/audit";
import { rootDb } from "@/lib/db/client";

/**
 * Authentication: email and password, sessions stored in our own PostgreSQL.
 * No third-party identity provider, no telemetry.
 *
 * Users cannot sign themselves up: accounts are created by the seed script
 * or by an admin. Sign-in is rate limited per IP address.
 */

const signInMax = Number(process.env.AUTH_SIGNIN_RATE_MAX ?? 5);
const signInWindow = Number(process.env.AUTH_SIGNIN_RATE_WINDOW_SECONDS ?? 60);

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  trustedOrigins: (process.env.AUTH_TRUSTED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  database: prismaAdapter(rootDb, { provider: "postgresql" }),
  telemetry: { enabled: false },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 10,
  },
  user: {
    additionalFields: {
      role: { type: "string", input: false },
      organizationId: { type: "string", input: false },
      ownerId: { type: "string", required: false, input: false },
      agentId: { type: "string", required: false, input: false },
      mustChangePassword: { type: "boolean", input: false },
      active: { type: "boolean", input: false },
    },
  },
  session: {
    expiresIn: 60 * 60 * 12, // 12 hours
    updateAge: 60 * 60,
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: signInWindow, max: signInMax },
    },
  },
  advanced: {
    // Caddy sets X-Forwarded-For and replaces any value sent by the client.
    ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
  },
  databaseHooks: {
    session: {
      create: {
        // Deactivated users cannot start a session.
        before: async (session) => {
          const user = await rootDb.user.findUnique({
            where: { id: session.userId },
            select: { active: true },
          });
          return user?.active ? undefined : false;
        },
        after: async (session) => {
          const user = await rootDb.user.findUnique({
            where: { id: session.userId },
            select: { organizationId: true },
          });
          await writeAudit({
            organizationId: user?.organizationId ?? null,
            userId: session.userId,
            action: "SIGN_IN",
            entity: "User",
            entityId: session.userId,
          });
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-out") return;
      const session = await auth.api.getSession({ headers: ctx.headers ?? new Headers() });
      if (!session) return;
      const user = session.user as { id: string; organizationId?: string };
      await writeAudit({
        organizationId: user.organizationId ?? null,
        userId: user.id,
        action: "SIGN_OUT",
        entity: "User",
        entityId: user.id,
      });
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const returned = ctx.context.returned;
      if (!(returned instanceof Error)) return;
      // Record the failed attempt without the typed email or password.
      const email = typeof ctx.body?.email === "string" ? ctx.body.email : undefined;
      const user = email
        ? await rootDb.user.findUnique({
            where: { email: email.toLowerCase() },
            select: { id: true, organizationId: true },
          })
        : null;
      await writeAudit({
        organizationId: user?.organizationId ?? null,
        userId: user?.id ?? null,
        action: "SIGN_IN_FAILED",
        entity: "User",
        entityId: user?.id,
      });
    }),
  },
  plugins: [nextCookies()],
});

/** Hashes a password the same way Better Auth does at sign-in. */
export async function hashPassword(password: string) {
  const ctx = await auth.$context;
  return ctx.password.hash(password);
}
