import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader, Stat } from "@/components/ui";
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
    <section data-testid="page-dashboard" className="flex flex-col gap-6">
      <PageHeader title={t("title")} lead={t("note")} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("totalAssets")} value={approved} testId="approved-count" />
        <Stat label={t("pendingAssets")} value={pending} />
      </div>
    </section>
  );
}
