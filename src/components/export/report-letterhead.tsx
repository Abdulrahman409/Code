import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { sansFamily } from "@/app/fonts";
import { directionOf, type Locale } from "@/i18n/config";
import { companyBrand } from "@/lib/branding";
import type { ScopedDb } from "@/lib/db/scoped";
import type { ReportKey } from "@/lib/export/keys";
import { footerCss, reportReference, riyadhStamp } from "@/lib/export/letterhead";

export type Figure = { label: string; value: ReactNode };

/**
 * The printed report's letterhead (design gap D20), shown only in print:
 * a 2.5 pt brand rule, the company's logo and name on the start side, the
 * report title, period and reference on the end side, then four summary
 * figures. The footer on every page is drawn by the print rules it adds.
 */
export async function ReportLetterhead({
  db,
  userName,
  report,
  title,
  period,
  figures,
}: {
  db: ScopedDb;
  userName: string;
  report: ReportKey;
  title: string;
  period: string;
  figures: [Figure, Figure, Figure, Figure];
}) {
  const now = new Date();
  const [brand, t, tApp, locale] = await Promise.all([
    companyBrand(db),
    getTranslations("letterhead"),
    getTranslations("app"),
    getLocale(),
  ]);
  const stamp = riyadhStamp(now);
  const css = footerCss({
    // Isolate the name and the time so mixed scripts keep their order.
    issued: t("issued", { name: `\u2068${userName}\u2069`, at: `\u2066${stamp}\u2069` }),
    pageWord: t("page"),
    ofWord: t("of"),
    rtl: directionOf(locale as Locale) === "rtl",
    fontFamily: sansFamily,
  });

  return (
    <>
      <style>{css}</style>
      <div className="print-letterhead" data-testid="print-letterhead" data-issued={stamp}>
        <div className="flex items-start justify-between gap-6">
          <div className="flex min-w-0 items-center gap-3">
            {brand.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- served by our own protected route
              <img src={brand.logoUrl} alt="" className="h-12 w-auto max-w-40 object-contain" />
            )}
            <span className="text-base font-semibold" data-testid="letterhead-company">
              {brand.name || tApp("shortName")}
            </span>
          </div>
          <div className="text-end">
            <p className="text-lg font-bold" data-testid="letterhead-title">
              {title}
            </p>
            <p className="text-xs" data-testid="letterhead-period">
              {period}
            </p>
            <p className="code text-xs" dir="ltr" data-testid="letterhead-ref">
              {reportReference(report, now)}
            </p>
          </div>
        </div>
        <dl className="print-kpis" data-testid="print-kpis">
          {figures.map((f) => (
            <div key={f.label} data-testid="print-kpi">
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}
