import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { OwnerForm } from "@/components/register/owner-form";
import { pageAccess } from "@/lib/authz/guard";

export default async function NewOwnerPage() {
  const { allowed } = await pageAccess("owner:manage", "owner-new");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("owner");
  return (
    <section data-testid="page-owner-new" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <OwnerForm />
    </section>
  );
}
