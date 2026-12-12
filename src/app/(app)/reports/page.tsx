import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";

export default async function ReportsPage() {
  const { allowed } = await pageAccess("reports:read", "reports");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("reports");
  return (
    <section data-testid="page-reports" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-sm text-gray-600">{t("note")}</p>
    </section>
  );
}
