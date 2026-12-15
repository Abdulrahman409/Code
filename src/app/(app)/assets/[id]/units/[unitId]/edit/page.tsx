import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { UnitForm } from "@/components/register/unit-form";
import { pageAccess } from "@/lib/authz/guard";
import { mayEdit } from "@/lib/review/status";
import { toFormValues } from "@/lib/register/format";

export default async function EditUnitPage({
  params,
}: PageProps<"/assets/[id]/units/[unitId]/edit">) {
  const { id, unitId } = await params;
  const { user, allowed, db } = await pageAccess("asset:write", "unit-edit");
  if (!allowed) return <AccessDenied />;
  const unit = await db.unit.findFirst({ where: { id: unitId, assetId: id } });
  const asset = await db.asset.findFirst({ where: { id }, select: { reviewStatus: true } });
  if (!unit || !asset || !mayEdit(user, asset.reviewStatus)) return <AccessDenied />;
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
