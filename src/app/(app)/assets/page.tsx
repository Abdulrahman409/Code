import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";

export default async function AssetsPage() {
  const { allowed, db } = await pageAccess("asset:read", "assets");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("assets");
  const assets = await db.asset.findMany({
    orderBy: { code: "asc" },
    select: { id: true, code: true, type: true, district: true, reviewStatus: true },
  });
  return (
    <section data-testid="page-assets" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {assets.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        <table className="w-full rounded-lg bg-white text-start shadow-sm">
          <thead className="bg-brand-light">
            <tr>
              <th className="p-2 text-start">{t("code")}</th>
              <th className="p-2 text-start">{t("type")}</th>
              <th className="p-2 text-start">{t("district")}</th>
              <th className="p-2 text-start">{t("status")}</th>
            </tr>
          </thead>
          <tbody>
            {assets.map((a) => (
              <tr key={a.id} className="border-t" data-testid="asset-row">
                <td className="p-2">
                  <Link href={`/assets/${a.id}`} className="text-brand underline">
                    {a.code}
                  </Link>
                </td>
                <td className="p-2">{t(`types.${a.type}`)}</td>
                <td className="p-2">{a.district}</td>
                <td className="p-2">{t(`reviewStatus.${a.reviewStatus}`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
