import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { Badge, PageHeader } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { fromDbDate } from "@/lib/leases/dates";
import { isolateDate } from "@/lib/leases/format";

/** Owners in the organization with their AI reading consent (fixed decision 2). */
export default async function OwnersPage() {
  const { allowed, db } = await pageAccess("owner:manage", "owners");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const owners = await db.owner.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      aiReadingConsent: true,
      aiConsentDate: true,
      aiConsentRecordedById: true,
    },
  });
  const recorders = await db.user.findMany({
    where: {
      id: { in: [...new Set(owners.flatMap((o) => o.aiConsentRecordedById ?? []))] },
    },
    select: { id: true, name: true },
  });
  const accounts = await db.user.findMany({
    where: { role: "OWNER", ownerId: { in: owners.map((o) => o.id) }, active: true },
    select: { ownerId: true },
  });
  const accessCount = (id: string) => accounts.filter((a) => a.ownerId === id).length;
  const recorder = (id: string | null) => recorders.find((u) => u.id === id)?.name ?? "—";

  return (
    <section data-testid="page-owners" className="flex flex-col gap-6">
      <PageHeader
        title={t("owners.title")}
        lead={t("owners.consentNote")}
        actions={
          <>
            <Link href="/ai-reading" data-testid="ai-accuracy-link" className="btn btn-secondary">
              {t("owners.accuracy")}
            </Link>
            <Link href="/owners/new" className="btn btn-primary">
              {t("register.newOwner")}
            </Link>
          </>
        }
      />
      <div className="card overflow-x-auto">
        <table className="data-table">
          <thead>
            <tr>
              <th className="p-2 text-start">{t("owner.name")}</th>
              <th className="p-2 text-start">{t("owners.consent")}</th>
              <th className="p-2 text-start">{t("owners.consentDate")}</th>
              <th className="p-2 text-start">{t("owners.recordedBy")}</th>
              <th className="p-2" />
              <th className="p-2 text-start">{t("owners.access")}</th>
            </tr>
          </thead>
          <tbody>
            {owners.map((o) => (
              <tr key={o.id} data-testid="owner-row" data-name={o.name}>
                <td className="p-2">{o.name}</td>
                <td>
                  <Badge tone={o.aiReadingConsent ? "success" : "neutral"} testId="consent-status">
                    {o.aiReadingConsent ? t("owners.on") : t("owners.off")}
                  </Badge>
                </td>
                <td className="p-2">
                  {o.aiConsentDate ? isolateDate(fromDbDate(o.aiConsentDate)) : "—"}
                </td>
                <td className="p-2">{recorder(o.aiConsentRecordedById)}</td>
                <td className="p-2">
                  <Link
                    href={`/owners/${o.id}/consent`}
                    data-testid="change-consent"
                    className="link"
                  >
                    {t("owners.change")}
                  </Link>
                </td>
                <td className="p-2">
                  <Link
                    href={`/owners/${o.id}/access`}
                    data-testid="manage-access"
                    data-count={accessCount(o.id)}
                    className="link"
                  >
                    {accessCount(o.id) === 0
                      ? t("owners.giveAccess")
                      : t("owners.accessCount", { count: accessCount(o.id) })}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
