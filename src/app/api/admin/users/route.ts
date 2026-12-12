import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/authz/guard";

/** GET /api/admin/users: users in the admin's organization. */
export const GET = protectedRoute("admin.users.list", "users:manage", async ({ db }) => {
  const users = await db.user.findMany({
    orderBy: { email: "asc" },
    select: { id: true, name: true, email: true, role: true },
  });
  return NextResponse.json({ users });
});
