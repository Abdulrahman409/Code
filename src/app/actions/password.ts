"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getCurrentUser } from "@/lib/authz/guard";
import { writeAudit } from "@/lib/db/audit";
import { rootDb } from "@/lib/db/client";

type State = { error: "mismatch" | "tooShort" | "failed" } | null;

/** The signed-in user changes their own password (required after an admin reset). */
export async function changePasswordAction(_prev: State, formData: FormData): Promise<State> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  if (newPassword !== String(formData.get("confirmPassword") ?? "")) return { error: "mismatch" };
  if (newPassword.length < 10) return { error: "tooShort" };

  try {
    await auth.api.changePassword({
      body: { currentPassword, newPassword, revokeOtherSessions: true },
      headers: await headers(),
    });
  } catch {
    return { error: "failed" };
  }
  await rootDb.user.update({ where: { id: user.userId }, data: { mustChangePassword: false } });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.userId,
    action: "PASSWORD_CHANGED",
    entity: "User",
    entityId: user.userId,
  });
  redirect("/");
}
