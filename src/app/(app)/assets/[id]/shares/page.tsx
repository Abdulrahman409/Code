import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { SharesForm } from "@/components/register/shares-form";
import { PageHeader } from "@/components/ui";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { mayEdit } from "@/lib/review/status";
import { assetShares } from "@/lib/shares/service";

/** Co-owners of a property and their parts (decided 19 December 2026). */
export default async function AssetSharesPage({ params }: PageProps<"/assets/[id]/shares">) {
  const { id } = await params;
  const { user, allowed, db } = await pageAccess("asset:shares", "assetShares");
  if (!allowed) return <AccessDenied />;
  const asset = await db.asset.findFirst({
    where: { id },
    select: { id: true, code: true, name: true, ownerId: true, reviewStatus: true },
  });
  if (!asset || !mayEdit(user, asset.reviewStatus)) {
    await logPageDenied(user, "assetShares");
    return <AccessDenied />;
  }
  const [shares, owners] = await Promise.all([
    assetShares(db, asset.id),
    db.owner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const t = await getTranslations();
  const locale = await getLocale();
  return (
    <section data-testid="page-asset-shares" className="flex flex-col gap-6">
      <PageHeader title={t("shares.title", { property: asset.name ?? asset.code })} />
      <p className="text-sm text-gray-600">
        {asset.reviewStatus === "PENDING" && can(user.role, "review:act")
          ? t("review.correctionNote")
          : t("register.draftNote")}
      </p>
      <p className="text-sm text-gray-600">{t("shares.intro")}</p>
      <SharesForm
        assetId={asset.id}
        leadOwnerId={asset.ownerId}
        owners={owners}
        initialTotal={shares?.total ?? null}
        initialRows={shares?.rows ?? []}
        cancelHref={`/assets/${asset.id}`}
        locale={locale}
      />
    </section>
  );
}
