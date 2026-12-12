import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";

export default async function DashboardPage() {
  const { allowed, db } = await pageAccess("dashboard:read", "dashboard");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("dashboard");
  const [approved, pending] = await Promise.all([
    db.asset.count({ where: { reviewStatus: "APPROVED" } }),
    db.asset.count({ where: { reviewStatus: { not: "APPROVED" } } }),
  ]);
  return (
    <section data-testid="page-dashboard" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg bg-white p-4 shadow-sm">
          <p className="text-sm text-gray-600">{t("totalAssets")}</p>
          <p className="text-3xl font-semibold" data-testid="approved-count">
            {approved}
          </p>
        </div>
        <div className="rounded-lg bg-white p-4 shadow-sm">
          <p className="text-sm text-gray-600">{t("pendingAssets")}</p>
          <p className="text-3xl font-semibold">{pending}</p>
        </div>
      </div>
      <p className="text-sm text-gray-600">{t("note")}</p>
    </section>
  );
}
