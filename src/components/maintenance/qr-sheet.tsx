import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Icon } from "@/components/icons";
import { PrintButton } from "@/components/maintenance/tenant-link-panel";
import type { Brand } from "@/lib/branding";
import { cityName } from "@/lib/cities/list";
import type { SheetSize } from "@/lib/maintenance/qr";

export type SheetUnit = {
  id: string;
  code: string;
  url: string;
  svg: string;
};

export type SheetAsset = {
  type: string;
  name: string | null;
  district: string | null;
  city: string | null;
};

/**
 * One printed sheet per unit (design gap D19). Nothing about the tenant, the
 * owner or the property's code: the property's name (or its district), the
 * unit, the code, the link and the company's maintenance phone.
 */
export async function QrSheets({
  brand,
  asset,
  units,
  size,
}: {
  brand: Brand;
  asset: SheetAsset;
  units: SheetUnit[];
  size: SheetSize;
}) {
  const locale = await getLocale();
  const other = locale === "ar" ? "en" : "ar";
  const [t, tOther, ta, tApp] = await Promise.all([
    getTranslations("qrSheet"),
    getTranslations({ locale: other, namespace: "qrSheet" }),
    getTranslations("assets"),
    getTranslations("app"),
  ]);
  const place = asset.name || asset.district || (asset.city ? cityName(asset.city, locale) : "");

  return (
    <>
      {/* Paper size for this page only; the report pages keep A4 with margins. */}
      <style>{`@page { size: ${size === "a4" ? "A4" : "A5"} portrait; margin: 0; }`}</style>
      <div className="flex flex-col items-center gap-6 print:block">
        {units.map((u) => (
          <article
            key={u.id}
            className="qr-sheet"
            data-size={size}
            data-testid="qr-sheet"
            data-unit={u.code}
          >
            <header className="qr-sheet-head">
              <div className="flex min-w-0 items-center gap-[3mm]">
                {brand.logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- served by our own protected route
                  <img
                    src={brand.logoUrl}
                    alt=""
                    className="qr-sheet-logo"
                    data-testid="sheet-logo"
                  />
                )}
                <span className="qr-sheet-company" data-testid="sheet-company">
                  {brand.name || tApp("shortName")}
                </span>
              </div>
              <span className="qr-sheet-emblem" aria-label={tApp("shortName")} role="img">
                <Icon name="building" className="" />
              </span>
            </header>

            <div className="qr-sheet-body">
              <p className="qr-sheet-type" data-testid="sheet-type">
                {ta(`types.${asset.type}`)}
              </p>
              <h1 className="qr-sheet-title" data-testid="sheet-title">
                {place && <>{place} · </>}
                {t("unit")}{" "}
                <bdi dir="ltr" className="code">
                  {u.code}
                </bdi>
              </h1>
              <div className="qr-sheet-code">
                <div
                  role="img"
                  aria-label={t("qrLabel")}
                  data-testid="sheet-qr"
                  dangerouslySetInnerHTML={{ __html: u.svg }}
                />
                <span className="qr-sheet-mark" aria-hidden />
                <span className="qr-sheet-mark" aria-hidden />
                <span className="qr-sheet-mark" aria-hidden />
                <span className="qr-sheet-mark" aria-hidden />
              </div>
              <p className="qr-sheet-say" data-testid="sheet-instruction">
                {t("instruction")}
              </p>
              <p className="qr-sheet-say-other" lang={other} dir={other === "ar" ? "rtl" : "ltr"}>
                {tOther("instruction")}
              </p>
            </div>

            <footer className="qr-sheet-foot">
              <div>
                <p className="qr-sheet-url" dir="ltr" data-testid="sheet-url">
                  {u.url}
                </p>
                <p className="qr-sheet-serial" dir="ltr" data-testid="sheet-serial">
                  {u.code}
                </p>
              </div>
              {brand.maintenancePhone && (
                <p className="qr-sheet-phone" data-testid="sheet-phone">
                  {t("phone")}{" "}
                  <bdi dir="ltr" className="code">
                    {brand.maintenancePhone}
                  </bdi>
                </p>
              )}
            </footer>
          </article>
        ))}
      </div>
    </>
  );
}

/** Back link, paper size switch and print button; never printed. */
export async function SheetControls({
  backHref,
  backLabel,
  size,
  path,
}: {
  backHref: string;
  backLabel: string;
  size: SheetSize;
  path: string;
}) {
  const t = await getTranslations("qrSheet");
  const sizeLink = (s: SheetSize) =>
    `rounded-md px-3 py-1.5 text-sm ${
      s === size ? "bg-brand-700 text-white" : "text-gray-700 hover:bg-gray-100"
    }`;
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3 print:hidden">
      <Link href={backHref} className="link">
        {backLabel}
      </Link>
      <div className="flex items-center gap-3">
        <span className="text-sm text-gray-600">{t("paper")}</span>
        <div className="card flex gap-1 p-1" data-testid="sheet-size">
          <Link
            href={path}
            data-testid="size-a5"
            aria-current={size === "a5" ? "page" : undefined}
            className={sizeLink("a5")}
          >
            A5
          </Link>
          <Link
            href={`${path}?size=a4`}
            data-testid="size-a4"
            aria-current={size === "a4" ? "page" : undefined}
            className={sizeLink("a4")}
          >
            A4
          </Link>
        </div>
        <PrintButton />
      </div>
    </div>
  );
}
