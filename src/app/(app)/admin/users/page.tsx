import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";
import { ResetPasswordForm } from "./reset-password-form";

export default async function UsersPage() {
  const { allowed, db } = await pageAccess("users:manage", "users");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const users = await db.user.findMany({
    orderBy: { email: "asc" },
    select: { id: true, name: true, email: true, role: true, mustChangePassword: true },
  });
  return (
    <section data-testid="page-users" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("users.title")}</h1>
      <table className="w-full rounded-lg bg-white shadow-sm">
        <thead className="bg-brand-light">
          <tr>
            <th className="p-2 text-start">{t("users.name")}</th>
            <th className="p-2 text-start">{t("users.email")}</th>
            <th className="p-2 text-start">{t("users.role")}</th>
            <th className="p-2 text-start" />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} className="border-t" data-testid={`user-row-${u.email}`}>
              <td className="p-2">{u.name}</td>
              <td className="p-2" dir="ltr">
                {u.email}
              </td>
              <td className="p-2">
                {t(`roles.${u.role}`)}
                {u.mustChangePassword && (
                  <span className="ms-2 text-xs text-amber-700">{t("users.mustChange")}</span>
                )}
              </td>
              <td className="p-2">
                <ResetPasswordForm userId={u.id} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
