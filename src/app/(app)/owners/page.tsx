import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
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
  const recorder = (id: string | null) => recorders.find((u) => u.id === id)?.name ?? "—";

  return (
    <section data-testid="page-owners" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t("owners.title")}</h1>
        <div className="flex gap-4">
          <Link
            href="/ai-reading"
            data-testid="ai-accuracy-link"
            className="rounded border border-brand px-4 py-2 text-brand"
          >
            {t("owners.accuracy")}
          </Link>
          <Link href="/owners/new" className="rounded border border-brand px-4 py-2 text-brand">
            {t("register.newOwner")}
          </Link>
        </div>
      </div>
      <p className="text-sm text-gray-600">{t("owners.consentNote")}</p>
      <table className="w-full rounded-lg bg-white text-start shadow-sm">
        <thead>
          <tr className="border-b text-start">
            <th className="p-2 text-start">{t("owner.name")}</th>
            <th className="p-2 text-start">{t("owners.consent")}</th>
            <th className="p-2 text-start">{t("owners.consentDate")}</th>
            <th className="p-2 text-start">{t("owners.recordedBy")}</th>
            <th className="p-2" />
          </tr>
        </thead>
        <tbody>
          {owners.map((o) => (
            <tr key={o.id} data-testid="owner-row" data-name={o.name} className="border-b">
              <td className="p-2">{o.name}</td>
              <td className="p-2" data-testid="consent-status">
                {o.aiReadingConsent ? t("owners.on") : t("owners.off")}
              </td>
              <td className="p-2">
                {o.aiConsentDate ? isolateDate(fromDbDate(o.aiConsentDate)) : "—"}
              </td>
              <td className="p-2">{recorder(o.aiConsentRecordedById)}</td>
              <td className="p-2">
                <Link
                  href={`/owners/${o.id}/consent`}
                  data-testid="change-consent"
                  className="text-brand underline"
                >
                  {t("owners.change")}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
