import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";

export default async function ReportsPage() {
  const { allowed } = await pageAccess("reports:read", "reports");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("reports");
  return (
    <section data-testid="page-reports" className="flex flex-col gap-6">
      <PageHeader title={t("title")} />
      <div className="card p-8 text-center text-sm text-gray-600">{t("note")}</div>
    </section>
  );
}
