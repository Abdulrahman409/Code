import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/access-denied";
import { pageAccess } from "@/lib/authz/guard";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { leaseLists, type LeaseRow } from "@/lib/leases/lists";

/**
 * Expiry alerts, arrears report and uncollected units (FR-08 to FR-10),
 * within the user's scope. Worked out on every visit, so always current.
 */
export default async function LeasesPage() {
  const { allowed, db } = await pageAccess("leases:lists", "leases");
  if (!allowed) return <AccessDenied />;
  const today = todayInRiyadh();
  const { alerts, arrears, arrearsTotal, uncollected } = await leaseLists(db, today);
  const t = await getTranslations();
  const locale = await getLocale();
  const sar = (h: number) => formatSar(h, locale);
  const card = "rounded border border-gray-200 bg-white p-4";
  const th = "p-1 text-start font-normal text-gray-600";

  const where = (r: LeaseRow): ReactNode[] => [
    <td key="a" className="p-1" dir="ltr">
      <Link href={`/assets/${r.assetId}`} className="text-brand underline">
        {r.assetCode}
      </Link>
    </td>,
    <td key="u" className="p-1" dir="ltr">
      {r.unitCode}
    </td>,
    <td key="t" className="p-1">
      <Link
        href={`/assets/${r.assetId}/units/${r.unitId}/leases/${r.leaseId}`}
        className="text-brand underline"
      >
        {r.tenantName}
      </Link>
    </td>,
  ];
  const whereHead = [
    <th key="a" className={th}>
      {t("leaseLists.asset")}
    </th>,
    <th key="u" className={th}>
      {t("leaseLists.unit")}
    </th>,
    <th key="t" className={th}>
      {t("leases.tenantName")}
    </th>,
  ];
  const empty = (text: string) => <p className="text-sm text-gray-600">{text}</p>;

  return (
    <section data-testid="page-leases" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t("leaseLists.title")}</h1>
      <p className="text-sm text-gray-600">{t("leaseLists.asOf", { date: isolateDate(today) })}</p>

      <div className={card} data-testid="alerts-list">
        <h2 className="mb-1 font-semibold">{t("leaseLists.alertsTitle")}</h2>
        <p className="mb-2 text-xs text-gray-600">{t("leaseLists.alertsNote")}</p>
        {alerts.length === 0 ? (
          empty(t("leaseLists.noAlerts"))
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr>
                {whereHead}
                <th className={th}>{t("leases.endDate")}</th>
                <th className={th}>{t("leases.alert")}</th>
                <th className={th}>{t("assets.status")}</th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((r) => (
                <tr key={r.leaseId} className="border-t" data-testid="alert-row">
                  {where(r)}
                  <td className="p-1">{isolateDate(r.endDate)}</td>
                  <td className="p-1" data-testid="alert-state">
                    {r.state === "ended"
                      ? t("leaseLists.endedAgo", { days: -r.daysLeft })
                      : t("leaseLists.endsIn", { days: r.daysLeft })}
                  </td>
                  <td className="p-1">{t(`assets.reviewStatus.${r.reviewStatus}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className={card} data-testid="arrears-list">
        <h2 className="mb-1 font-semibold">{t("leaseLists.arrearsTitle")}</h2>
        <p className="mb-2 text-xs text-gray-600">{t("leaseLists.approvedOnly")}</p>
        {arrears.length === 0 ? (
          empty(t("leaseLists.noArrears"))
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr>
                {whereHead}
                {(["upTo90", "upTo365", "over365", "total"] as const).map((k) => (
                  <th key={k} className={th}>
                    {t(`leases.ageing.${k}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {arrears.map((r) => (
                <tr key={r.leaseId} className="border-t" data-testid="arrears-row">
                  {where(r)}
                  <td className="p-1">{sar(r.ageing.upTo90)}</td>
                  <td className="p-1">{sar(r.ageing.upTo365)}</td>
                  <td className="p-1">{sar(r.ageing.over365)}</td>
                  <td className="p-1 font-semibold" data-testid="arrears-total">
                    {sar(r.ageing.total)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 font-semibold" data-testid="arrears-sum">
                <td className="p-1" colSpan={3}>
                  {t("leaseLists.total")}
                </td>
                <td className="p-1">{sar(arrearsTotal.upTo90)}</td>
                <td className="p-1">{sar(arrearsTotal.upTo365)}</td>
                <td className="p-1">{sar(arrearsTotal.over365)}</td>
                <td className="p-1">{sar(arrearsTotal.total)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      <div className={card} data-testid="uncollected-list">
        <h2 className="mb-1 font-semibold">{t("leaseLists.uncollectedTitle")}</h2>
        <p className="mb-2 text-xs text-gray-600">{t("leaseLists.uncollectedNote")}</p>
        {uncollected.length === 0 ? (
          empty(t("leaseLists.noUncollected"))
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr>
                {whereHead}
                <th className={th}>{t("leases.startDate")}</th>
                <th className={th}>{t("leaseLists.overdueSoFar")}</th>
                <th className={th}>{t("leases.annualRent")}</th>
              </tr>
            </thead>
            <tbody>
              {uncollected.map((r) => (
                <tr key={r.leaseId} className="border-t" data-testid="uncollected-row">
                  {where(r)}
                  <td className="p-1">{isolateDate(r.startDate)}</td>
                  <td className="p-1 font-semibold">{sar(r.ageing.total)}</td>
                  <td className="p-1">{sar(r.annualRent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
