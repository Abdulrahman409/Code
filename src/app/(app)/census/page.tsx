import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";

export default async function CensusPage() {
  const { allowed, db } = await pageAccess("census:read", "census");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const groups = await db.asset.groupBy({ by: ["reviewStatus"], _count: { _all: true } });
  return (
    <section data-testid="page-census" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("census.title")}</h1>
      <h2 className="font-semibold">{t("census.byStatus")}</h2>
      <ul className="list-inside list-disc">
        {groups.map((g) => (
          <li key={g.reviewStatus}>
            {t(`assets.reviewStatus.${g.reviewStatus}`)}: {g._count._all}
          </li>
        ))}
      </ul>
      <p className="text-sm text-gray-600">{t("census.note")}</p>
    </section>
  );
}
