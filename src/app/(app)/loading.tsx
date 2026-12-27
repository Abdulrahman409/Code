import { getTranslations } from "next-intl/server";

/**
 * Shown while a page's figures are being read: grey blocks in the shape of a
 * page (title, summary cards, a table), so the screen does not sit blank.
 */
export default async function Loading() {
  const t = await getTranslations("common");
  return (
    <div role="status" data-testid="page-loading" className="flex flex-col gap-4">
      <span className="sr-only">{t("loading")}</span>
      <div className="skeleton h-8 w-56" />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="skeleton h-40 lg:col-span-2" />
        <div className="skeleton h-40" />
      </div>
      <div className="skeleton h-64" />
    </div>
  );
}
