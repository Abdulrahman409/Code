import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { writeAudit } from "@/lib/db/audit";
import { rootDb } from "@/lib/db/client";

/**
 * Authentication: email and password, sessions stored in our own PostgreSQL.
 * No third-party identity provider, no telemetry.
 *
 * Users cannot sign themselves up: accounts are created by the seed script
 * or by an admin.
 *
 * Sign-in is limited twice. Per account: after `AUTH_SIGNIN_RATE_MAX` failed
 * tries in the window, that account waits, whatever address the tries came
 * from. Per address: a higher ceiling, because a whole office can reach the
 * server as one address (Docker Desktop on the Mac, or one office router).
 */

const signInMax = Number(process.env.AUTH_SIGNIN_RATE_MAX ?? 5);
const signInWindow = Number(process.env.AUTH_SIGNIN_RATE_WINDOW_SECONDS ?? 60);
const signInAddressMax = Number(process.env.AUTH_SIGNIN_ADDRESS_RATE_MAX ?? 30);

/** True when this account has used up its failed tries for the window. */
async function accountMustWait(email: string) {
  const user = await rootDb.user.findUnique({
    where: { email: email.toLowerCase() },
    select: { id: true },
  });
  if (!user) return false;
  const failed = await rootDb.auditLog.count({
    where: {
      action: "SIGN_IN_FAILED",
      entity: "User",
      entityId: user.id,
      createdAt: { gt: new Date(Date.now() - signInWindow * 1000) },
    },
  });
  return failed >= signInMax;
}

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
      "/sign-in/email": { window: signInWindow, max: signInAddressMax },
    },
  },
  advanced: {
    // Caddy sets X-Forwarded-For and replaces any value sent by the client.
    ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
    // Two copies on one machine (https://localhost and https://localhost:8443)
    // share the browser's cookies for "localhost". A different prefix keeps a
    // sign-in to one from ending the session on the other.
    ...(process.env.AUTH_COOKIE_PREFIX ? { cookiePrefix: process.env.AUTH_COOKIE_PREFIX } : {}),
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
            select: { organizationId: true, mustChangePassword: true },
          });
          await writeAudit({
            organizationId: user?.organizationId ?? null,
            userId: session.userId,
            action: "SIGN_IN",
            entity: "User",
            entityId: session.userId,
            // A sign-in with the temporary password from a reset is marked,
            // so the log shows every use of it between the reset and the change.
            after: user?.mustChangePassword ? { temporaryPassword: true } : undefined,
          });
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email") {
        const email = typeof ctx.body?.email === "string" ? ctx.body.email : "";
        if (email && (await accountMustWait(email))) {
          throw new APIError("TOO_MANY_REQUESTS", { message: "Too many sign-in attempts" });
        }
        return;
      }
      // A user's name and details are set by the admin, on audited screens.
      // The library's own "update user" call would change them with no trace.
      if (ctx.path === "/update-user") {
        throw new APIError("FORBIDDEN", { message: "Not available" });
      }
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
      const returned = ctx.context.returned;
      if (ctx.path === "/change-password") {
        // Recorded here, so a change made through the sign-in service
        // directly is logged like one made on the change-password page.
        const changed = ctx.context.session?.user as
          { id: string; organizationId?: string } | undefined;
        if (returned instanceof Error || !changed) return;
        await rootDb.user.update({
          where: { id: changed.id },
          data: { mustChangePassword: false },
        });
        await writeAudit({
          organizationId: changed.organizationId ?? null,
          userId: changed.id,
          action: "PASSWORD_CHANGED",
          entity: "User",
          entityId: changed.id,
        });
        return;
      }
      if (ctx.path !== "/sign-in/email") return;
      if (!(returned instanceof Error)) return;
      // A try refused by the limit is not another failed try.
      if (returned instanceof APIError && returned.status === "TOO_MANY_REQUESTS") return;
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
