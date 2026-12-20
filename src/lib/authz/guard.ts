import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { auth } from "@/lib/auth";
import { writeAudit } from "@/lib/db/audit";
import { rootDb } from "@/lib/db/client";
import { withoutValues } from "@/lib/db/errors";
import { getScopedDb, type ScopedDb } from "@/lib/db/scoped";
import { can, type Permission } from "./permissions";
import { AccessDeniedError, InputError, type UserContext } from "./types";
import { zodFieldErrors } from "./field-errors";

export { zodFieldErrors };

/**
 * Server-side guards. Every page, server action and route handler goes
 * through one of these. Hiding a link in the menu is never the only check.
 */

type CurrentUser = UserContext & { name: string; mustChangePassword: boolean };

/** The signed-in user, read fresh from the database, or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const user = await rootDb.user.findUnique({ where: { id: session.user.id } });
  if (!user || !user.active) return null;
  return {
    userId: user.id,
    organizationId: user.organizationId,
    role: user.role,
    ownerId: user.ownerId,
    agentId: user.agentId,
    name: user.name,
    mustChangePassword: user.mustChangePassword,
  };
}

async function logDenied(user: UserContext | null, what: string) {
  await writeAudit({
    organizationId: user?.organizationId ?? null,
    userId: user?.userId ?? null,
    action: "ACCESS_DENIED",
    entity: what,
  });
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

/** For pages: signed in and password not pending a change, otherwise redirect. */
export async function requirePageUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  return user;
}

/**
 * Freezes any month that has ended (after-pilot item 10) before the request
 * reads or changes anything, so nothing entered after a month ends reaches
 * it. Loaded on demand to keep the guard free of report code. A failure is
 * logged and the request goes on; the next request tries again.
 */
async function freezeEndedMonths(user: UserContext) {
  try {
    const [{ ensureSnapshots }, { todayInRiyadh }] = await Promise.all([
      import("@/lib/snapshots/service"),
      import("@/lib/leases/dates"),
    ]);
    await ensureSnapshots(user.organizationId, todayInRiyadh());
  } catch (err) {
    const safe = withoutValues(err);
    console.error("monthly snapshot failed:", safe instanceof Error ? safe.message : "error");
  }
}

/**
 * For pages that need a permission. Returns `allowed: false` so the page can
 * render the access denied message; the attempt is logged.
 */
export async function pageAccess(permission: Permission, page: string) {
  const user = await requirePageUser();
  await freezeEndedMonths(user);
  const allowed = can(user.role, permission);
  if (!allowed) await logDenied(user, `page:${page}`);
  return { user, allowed, db: getScopedDb(user) };
}

/** For pages: logs a record the user asked for that is outside their scope. */
export async function logPageDenied(user: UserContext, page: string) {
  await logDenied(user, `page:${page}`);
}

// ---------------------------------------------------------------------------
// Server actions
// ---------------------------------------------------------------------------

export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: "unauthenticated" | "password_change_required" | "forbidden" | "invalid";
      /** Field name to message key, for "invalid". */
      fieldErrors?: Record<string, string>;
      /** The submitted text values, so the form can show them again. */
      values?: Record<string, string>;
    };

/** Text fields of a form submission (files and framework fields left out). */
function textValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$ACTION")) out[key] = value;
  }
  return out;
}

/**
 * Wraps a server action: checks sign-in, role permission and input, and gives
 * the handler a database client scoped to the user. Any attempt to touch a
 * record outside the user's scope ends as `forbidden` and is logged.
 */
export function protectedAction<S extends z.ZodType, T>(
  name: string,
  permission: Permission,
  schema: S,
  handler: (ctx: { user: CurrentUser; db: ScopedDb; input: z.infer<S> }) => Promise<T>,
) {
  return async (_prev: ActionResult<T> | null, formData: FormData): Promise<ActionResult<T>> => {
    const user = await getCurrentUser();
    if (!user) return { ok: false, error: "unauthenticated" };
    if (user.mustChangePassword) return { ok: false, error: "password_change_required" };
    if (!can(user.role, permission)) {
      await logDenied(user, `action:${name}`);
      return { ok: false, error: "forbidden" };
    }
    await freezeEndedMonths(user);
    const values = textValues(formData);
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      return { ok: false, error: "invalid", fieldErrors: zodFieldErrors(parsed.error), values };
    }
    try {
      const data = await handler({ user, db: getScopedDb(user), input: parsed.data });
      return { ok: true, data };
    } catch (err) {
      if (err instanceof InputError) {
        return { ok: false, error: "invalid", fieldErrors: err.fields, values };
      }
      if (err instanceof AccessDeniedError) {
        await logDenied(user, `action:${name}`);
        return { ok: false, error: "forbidden" };
      }
      throw withoutValues(err);
    }
  };
}

// ---------------------------------------------------------------------------
// Route handlers
// ---------------------------------------------------------------------------

type RouteContext<P> = { params: Promise<P> };

/**
 * Wraps a route handler. 401 when not signed in, 403 when the role lacks the
 * permission or the record is outside the user's scope. A record that does
 * not exist also answers 403, so IDs from other organizations reveal nothing.
 */
export function protectedRoute<P = Record<string, string>>(
  name: string,
  permission: Permission,
  handler: (ctx: {
    user: CurrentUser;
    db: ScopedDb;
    request: Request;
    params: P;
  }) => Promise<Response>,
) {
  return async (request: Request, context: RouteContext<P>): Promise<Response> => {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    if (user.mustChangePassword) {
      return NextResponse.json({ error: "password_change_required" }, { status: 403 });
    }
    if (!can(user.role, permission)) {
      await logDenied(user, `route:${name}`);
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    await freezeEndedMonths(user);
    try {
      return await handler({ user, db: getScopedDb(user), request, params: await context.params });
    } catch (err) {
      if (err instanceof AccessDeniedError) {
        await logDenied(user, `route:${name}`);
        return NextResponse.json({ error: "forbidden" }, { status: 403 });
      }
      throw withoutValues(err);
    }
  };
}

/** Use in a route handler when a lookup through the scoped client found nothing. */
export function deny(): never {
  throw new AccessDeniedError();
}
