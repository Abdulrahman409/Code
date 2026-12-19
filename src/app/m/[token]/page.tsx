import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Icon } from "@/components/icons";
import { LanguageSwitch } from "@/components/language-switch";
import { TenantRequestForm } from "@/components/maintenance/tenant-form";
import { cityName } from "@/lib/cities/list";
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
  const ta = await getTranslations("assets");
  const tApp = await getTranslations("app");
  const locale = await getLocale();
  // The property's name, or "Building in Al Olaya" when it has none, then the
  // unit: enough for the tenant to know the link is theirs, never the
  // property's code, owner or address.
  const place = !info
    ? ""
    : info.assetName
      ? info.assetName
      : [
          info.assetType ? ta(`types.${info.assetType}`) : null,
          info.district || (info.city ? cityName(info.city, locale) : null),
        ]
          .filter(Boolean)
          .join(t("in"));

  return (
    <main className="min-h-screen bg-surface px-4 py-4" data-testid="page-tenant-link">
      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-4">
        {info ? (
          <>
            <header className="card flex flex-col gap-3 p-4" data-testid="tenant-header">
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 font-semibold text-gray-900">
                  {info.hasLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- served by our own route
                    <img
                      src={`/api/public/maintenance/${encodeURIComponent(token)}/logo`}
                      alt=""
                      className="size-8 rounded-lg object-contain"
                      data-testid="tenant-logo"
                    />
                  ) : (
                    <span
                      className="grid size-8 place-items-center rounded-lg bg-brand-700 text-white"
                      aria-hidden
                    >
                      <Icon name="wrench" className="size-4" />
                    </span>
                  )}
                  {info.companyName || t("title")}
                </p>
                <LanguageSwitch />
              </div>
              <div>
                <h1 className="text-xl font-semibold text-gray-900">{t("title")}</h1>
                <p
                  className="mt-1 flex items-center gap-1.5 text-sm text-gray-700"
                  data-testid="tenant-unit"
                >
                  <Icon name="lock" className="size-3.5 text-gray-500" />
                  {place && <span data-testid="tenant-place">{place} ·</span>}
                  <span>
                    {t("unit")}{" "}
                    <bdi dir="ltr" className="code">
                      {info.unitCode}
                    </bdi>
                  </span>
                </p>
              </div>
            </header>
            <TenantRequestForm token={token} tiles={info.tiles} />
          </>
        ) : (
          <div className="card mt-8 p-6 text-center" data-testid="tenant-link-invalid">
            <h1 className="text-lg font-semibold text-gray-900">{t("invalidTitle")}</h1>
            <p className="mt-2 text-sm text-gray-600">{t("invalidBody")}</p>
          </div>
        )}
        <p
          className="flex items-center justify-center gap-1.5 py-2 text-xs text-gray-500"
          data-testid="tenant-footer"
        >
          <Icon name="building" className="size-3.5" />
          {t("managedBy", { platform: tApp("name") })}
        </p>
      </div>
    </main>
  );
}
