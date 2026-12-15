import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { LeaseForm } from "@/components/leases/lease-form";
import { pageAccess } from "@/lib/authz/guard";

export default async function NewLeasePage({
  params,
}: PageProps<"/assets/[id]/units/[unitId]/leases/new">) {
  const { id, unitId } = await params;
  const { allowed, db } = await pageAccess("lease:write", "lease-new");
  if (!allowed) return <AccessDenied />;
  const unit = await db.unit.findFirst({ where: { id: unitId, assetId: id } });
  if (!unit) return <AccessDenied />;
  const t = await getTranslations("leases");
  return (
    <section data-testid="page-lease-new" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">
        {t("add")} · <bdi dir="ltr">{unit.code}</bdi>
      </h1>
      <LeaseForm
        assetId={id}
        unitId={unit.id}
        initial={{}}
        locked={false}
        cancelHref={`/assets/${id}/units/${unit.id}`}
      />
    </section>
  );
}
