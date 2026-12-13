import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { AssetForm } from "@/components/register/asset-form";
import { pageAccess } from "@/lib/authz/guard";
import { assetFormChoices } from "@/lib/register/queries";
import { toFormValues } from "@/lib/register/format";

export default async function EditAssetPage({ params }: PageProps<"/assets/[id]/edit">) {
  const { id } = await params;
  const { allowed, db } = await pageAccess("asset:write", "asset-edit");
  if (!allowed) return <AccessDenied />;
  const asset = await db.asset.findFirst({ where: { id } });
  if (!asset) return <AccessDenied />;
  const [land, warehouse, building, choices] = await Promise.all([
    db.landDetails.findFirst({ where: { assetId: id } }),
    db.warehouseDetails.findFirst({ where: { assetId: id } }),
    db.buildingDetails.findFirst({ where: { assetId: id } }),
    assetFormChoices(db),
  ]);
  const t = await getTranslations();
  const initial = toFormValues(land, warehouse, building, asset);
  return (
    <section data-testid="page-asset-edit" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("assetForm.editTitle", { code: asset.code })}</h1>
      <p className="text-sm text-gray-600">{t("register.draftNote")}</p>
      <AssetForm
        mode="edit"
        initial={initial}
        choices={choices}
        canAssign={false}
        cancelHref={`/assets/${id}`}
      />
    </section>
  );
}
