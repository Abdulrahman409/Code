import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { ResetPasswordForm } from "./reset-password-form";

export default async function UsersPage() {
  const { allowed, db, user } = await pageAccess("users:manage", "users");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const users = await db.user.findMany({
    orderBy: { email: "asc" },
    select: { id: true, name: true, email: true, role: true, mustChangePassword: true },
  });
  return (
    <section data-testid="page-users" className="flex flex-col gap-6">
      <PageHeader title={t("users.title")} />
      <div className="card overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th className="p-2 text-start">{t("users.name")}</th>
              <th className="p-2 text-start">{t("users.email")}</th>
              <th className="p-2 text-start">{t("users.role")}</th>
              <th className="p-2 text-start" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} data-testid={`user-row-${u.email}`}>
                <td className="p-2">{u.name}</td>
                <td className="p-2" dir="ltr">
                  {u.email}
                </td>
                <td className="p-2">
                  {t(`roles.${u.role}`)}
                  {u.mustChangePassword && (
                    <span className="badge badge-warning ms-2">{t("users.mustChange")}</span>
                  )}
                </td>
                <td className="p-2">
                  {u.id === user.userId ? (
                    // Resetting your own password would sign you out with a password you
                    // never saw; use the change-password page instead.
                    <Link
                      href="/change-password"
                      data-testid="own-password"
                      className="text-sm link"
                    >
                      {t("users.changeOwn")}
                    </Link>
                  ) : (
                    <ResetPasswordForm userId={u.id} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
