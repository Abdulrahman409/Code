import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui";
import { ThresholdForm } from "@/components/settings/threshold-form";
import { pageAccess } from "@/lib/authz/guard";
import { aiThreshold } from "@/lib/settings/service";

export default async function SettingsPage() {
  const { allowed, db } = await pageAccess("settings:manage", "settings");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("settings");
  const threshold = await aiThreshold(db);
  return (
    <section data-testid="page-settings" className="flex flex-col gap-6">
      <PageHeader title={t("title")} />
      <ThresholdForm percent={threshold === null ? null : Math.round(threshold * 100)} />
      <p className="text-sm text-gray-600">{t("note")}</p>
    </section>
  );
}
