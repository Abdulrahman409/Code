import { getTranslations } from "next-intl/server";

export async function AccessDenied() {
  const t = await getTranslations("common");
  return (
    <div
      role="alert"
      data-testid="access-denied"
      className="rounded border border-red-200 bg-red-50 p-4 text-red-800"
    >
      {t("accessDenied")}
    </div>
  );
}
