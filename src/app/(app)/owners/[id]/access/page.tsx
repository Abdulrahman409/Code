import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import {
  GrantAccessForm,
  ResetOwnerPasswordForm,
  SetOwnerAccessForm,
} from "@/components/owners/access-forms";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";

/** Sign-ins for one owner: give access, issue a new password, stop or restore. */
export default async function OwnerAccessPage({ params }: PageProps<"/owners/[id]/access">) {
  const { allowed, db } = await pageAccess("owner:manage", "owner-access");
  if (!allowed) return <AccessDenied />;
  const { id } = await params;
  const owner = await db.owner.findFirst({ where: { id }, select: { id: true, name: true } });
  if (!owner) notFound();
  const accounts = await db.user.findMany({
    where: { ownerId: owner.id, role: "OWNER" },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, email: true, active: true, mustChangePassword: true },
  });
  const t = await getTranslations("ownerAccess");

  return (
    <section data-testid="page-owner-access" className="flex flex-col gap-6">
      <PageHeader title={t("title", { name: owner.name })} lead={t("lead")} />

      <Panel title={t("accounts")} flush>
        {accounts.length === 0 ? (
          <p data-testid="no-accounts" className="p-5 text-sm text-gray-600">
            {t("none")}
          </p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("name")}</th>
                <th>{t("email")}</th>
                <th>{t("status")}</th>
                <th />
                <th />
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id} data-testid="owner-account" data-email={a.email}>
                  <td>{a.name}</td>
                  <td dir="ltr" className="text-start">
                    {a.email}
                  </td>
                  <td>
                    <Badge
                      tone={!a.active ? "danger" : a.mustChangePassword ? "warning" : "success"}
                      testId="account-status"
                    >
                      {!a.active ? t("stopped") : a.mustChangePassword ? t("pending") : t("active")}
                    </Badge>
                  </td>
                  <td>{a.active && <ResetOwnerPasswordForm userId={a.id} />}</td>
                  <td>
                    <SetOwnerAccessForm userId={a.id} active={a.active} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title={t("grant")} lead={t("grantLead")}>
        <GrantAccessForm ownerId={owner.id} />
      </Panel>
    </section>
  );
}
