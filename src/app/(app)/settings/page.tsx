import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";

export default async function SettingsPage() {
  const { allowed } = await pageAccess("settings:manage", "settings");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("settings");
  return (
    <section data-testid="page-settings" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-sm text-gray-600">{t("note")}</p>
    </section>
  );
}
