import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";

export default async function ReviewPage() {
  const { allowed, db } = await pageAccess("review:read", "review");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("review");
  const count = await db.submission.count({ where: { status: "PENDING" } });
  return (
    <section data-testid="page-review" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p>{t("pending", { count })}</p>
      <p className="text-sm text-gray-600">{t("note")}</p>
    </section>
  );
}
