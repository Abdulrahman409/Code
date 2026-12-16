import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { UnitForm } from "@/components/register/unit-form";
import { pageAccess } from "@/lib/authz/guard";
import { mayEdit } from "@/lib/review/status";

export default async function NewUnitPage({ params }: PageProps<"/assets/[id]/units/new">) {
  const { id } = await params;
  const { user, allowed, db } = await pageAccess("asset:write", "unit-new");
  if (!allowed) return <AccessDenied />;
  const asset = await db.asset.findFirst({
    where: { id },
    select: { id: true, code: true, type: true, reviewStatus: true },
  });
  if (!asset || !mayEdit(user, asset.reviewStatus)) return <AccessDenied />;
  const t = await getTranslations("register");
  if (asset.type === "LAND") return <p>{t("landNoUnits")}</p>;
  if (asset.type === "REST_HOUSE") return <p>{t("restHouseOneUnit")}</p>;
  return (
    <section data-testid="page-unit-new" className="flex flex-col gap-6">
      <h1 className="page-title">
        {t("addUnit")} · {asset.code}
      </h1>
      <UnitForm assetId={asset.id} initial={{}} cancelHref={`/assets/${asset.id}`} />
    </section>
  );
}
