import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui";
import { SuggestionPanel } from "@/components/ai-reading/suggestion-panel";
import { AssetForm } from "@/components/register/asset-form";
import { deedSuggestions } from "@/lib/ai-reading/queries";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { mayEdit } from "@/lib/review/status";
import { assetFormChoices } from "@/lib/register/queries";
import { toFormValues } from "@/lib/register/format";

export default async function EditAssetPage({ params }: PageProps<"/assets/[id]/edit">) {
  const { id } = await params;
  const { user, allowed, db } = await pageAccess("asset:write", "asset-edit");
  if (!allowed) return <AccessDenied />;
  const asset = await db.asset.findFirst({ where: { id } });
  if (!asset || !mayEdit(user, asset.reviewStatus)) return <AccessDenied />;
  const [land, warehouse, building, restHouse, choices, deeds] = await Promise.all([
    db.landDetails.findFirst({ where: { assetId: id } }),
    db.warehouseDetails.findFirst({ where: { assetId: id } }),
    db.buildingDetails.findFirst({ where: { assetId: id } }),
    db.restHouseDetails.findFirst({ where: { assetId: id } }),
    assetFormChoices(db),
    deedSuggestions(db, id),
  ]);
  const t = await getTranslations();
  const initial = toFormValues(land, warehouse, building, restHouse, asset);
  return (
    <section data-testid="page-asset-edit" className="flex flex-col gap-6">
      <PageHeader title={t("assetForm.editTitle", { code: asset.code })} />
      <p className="text-sm text-gray-600">
        {asset.reviewStatus === "PENDING" && can(user.role, "review:act")
          ? t("review.correctionNote")
          : t("register.draftNote")}
      </p>
      <SuggestionPanel readings={deeds} formTestId="asset-form" />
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
