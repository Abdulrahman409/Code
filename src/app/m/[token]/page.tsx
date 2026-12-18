import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Icon } from "@/components/icons";
import { LanguageSwitch } from "@/components/language-switch";
import { TenantRequestForm } from "@/components/maintenance/tenant-form";
import { publicLinkInfo } from "@/lib/maintenance/tenant-link";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * The tenant's page, opened from a unit's QR code. No sign-in. A wrong or
 * replaced link shows the same short message and nothing about the property.
 */
export default async function TenantLinkPage({ params }: PageProps<"/m/[token]">) {
  const { token } = await params;
  const info = await publicLinkInfo(token);
  const t = await getTranslations("tenantLink");

  return (
    <main className="min-h-screen bg-gray-50 px-4 py-6" data-testid="page-tenant-link">
      <div className="mx-auto flex w-full max-w-lg flex-col gap-5">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 font-semibold text-gray-900">
            <span
              className="grid size-8 place-items-center rounded-lg bg-brand-800 text-white"
              aria-hidden
            >
              <Icon name="wrench" className="size-4" />
            </span>
            {info?.companyName || t("title")}
          </p>
          <LanguageSwitch />
        </div>
        {info ? (
          <>
            <div>
              <h1 className="text-xl font-semibold text-gray-900">{t("title")}</h1>
              <p className="mt-1 text-sm text-gray-600" data-testid="tenant-unit">
                {t("unit")} <bdi dir="ltr">{info.unitCode}</bdi>
              </p>
            </div>
            <TenantRequestForm token={token} jobTypes={info.jobTypes} />
          </>
        ) : (
          <div className="card p-6 text-center" data-testid="tenant-link-invalid">
            <h1 className="text-lg font-semibold text-gray-900">{t("invalidTitle")}</h1>
            <p className="mt-2 text-sm text-gray-600">{t("invalidBody")}</p>
          </div>
        )}
      </div>
    </main>
  );
}
