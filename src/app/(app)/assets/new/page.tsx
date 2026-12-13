import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { AssetForm } from "@/components/register/asset-form";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { assetFormChoices } from "@/lib/register/queries";

export default async function NewAssetPage() {
  const { user, allowed, db } = await pageAccess("asset:create", "asset-new");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const choices = await assetFormChoices(db);
  return (
    <section data-testid="page-asset-new" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("assetForm.createTitle")}</h1>
      <p className="text-sm text-gray-600">{t("register.draftNote")}</p>
      <AssetForm
        mode="create"
        initial={{}}
        choices={choices}
        canAssign={can(user.role, "asset:assign")}
        cancelHref="/assets"
      />
    </section>
  );
}
