import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { SuggestionPanel } from "@/components/ai-reading/suggestion-panel";
import { LeaseForm } from "@/components/leases/lease-form";
import { leaseSuggestions } from "@/lib/ai-reading/queries";
import { pageAccess } from "@/lib/authz/guard";
import { toFormValues } from "@/lib/register/format";

export default async function EditLeasePage({
  params,
}: PageProps<"/assets/[id]/units/[unitId]/leases/[leaseId]/edit">) {
  const { id, unitId, leaseId } = await params;
  const { allowed, db } = await pageAccess("lease:write", "lease-edit");
  if (!allowed) return <AccessDenied />;
  const unit = await db.unit.findFirst({ where: { id: unitId, assetId: id } });
  const lease = unit ? await db.lease.findFirst({ where: { id: leaseId, unitId: unit.id } }) : null;
  if (!unit || !lease) return <AccessDenied />;
  const collected = await db.payment.count({
    where: { leaseId: lease.id, amountCollected: { gt: 0 } },
  });
  const t = await getTranslations("leases");
  const leaseHref = `/assets/${id}/units/${unit.id}/leases/${lease.id}`;
  return (
    <section data-testid="page-lease-edit" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">
        {t("edit")} · <bdi dir="ltr">{unit.code}</bdi>
      </h1>
      <SuggestionPanel readings={await leaseSuggestions(db, id)} formTestId="lease-form" />
      <LeaseForm
        assetId={id}
        unitId={unit.id}
        initial={toFormValues(lease)}
        locked={collected > 0}
        cancelHref={leaseHref}
      />
    </section>
  );
}
