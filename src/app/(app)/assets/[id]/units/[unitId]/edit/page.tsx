import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { UnitForm } from "@/components/register/unit-form";
import { pageAccess } from "@/lib/authz/guard";
import { toFormValues } from "@/lib/register/format";

export default async function EditUnitPage({
  params,
}: PageProps<"/assets/[id]/units/[unitId]/edit">) {
  const { id, unitId } = await params;
  const { allowed, db } = await pageAccess("asset:write", "unit-edit");
  if (!allowed) return <AccessDenied />;
  const unit = await db.unit.findFirst({ where: { id: unitId, assetId: id } });
  if (!unit) return <AccessDenied />;
  const t = await getTranslations("register");
  return (
    <section data-testid="page-unit-edit" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">
        {t("editUnit")} · {unit.code}
      </h1>
      <UnitForm assetId={id} initial={toFormValues(unit)} cancelHref={`/assets/${id}`} />
    </section>
  );
}
