import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ConsentForm } from "@/components/owners/consent-form";
import { pageAccess } from "@/lib/authz/guard";
import { fromDbDate, todayInRiyadh } from "@/lib/leases/dates";

export default async function OwnerConsentPage({ params }: PageProps<"/owners/[id]/consent">) {
  const { allowed, db } = await pageAccess("owner:manage", "owner-consent");
  if (!allowed) return <AccessDenied />;
  const { id } = await params;
  const owner = await db.owner.findFirst({
    where: { id },
    select: { id: true, name: true, aiReadingConsent: true, aiConsentDate: true },
  });
  if (!owner) notFound();
  const t = await getTranslations("owners");
  return (
    <section data-testid="page-owner-consent" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("consentTitle", { name: owner.name })}</h1>
      <p className="text-sm text-gray-600">{t("consentExplain")}</p>
      <ConsentForm
        ownerId={owner.id}
        consent={owner.aiReadingConsent}
        consentDate={owner.aiConsentDate ? fromDbDate(owner.aiConsentDate) : todayInRiyadh()}
      />
    </section>
  );
}
