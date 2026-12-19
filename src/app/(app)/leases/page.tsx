import { PeekLink } from "@/components/peek/peek-link";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader, ReviewBadge } from "@/components/ui";
import { ExportButtons } from "@/components/export/export-buttons";
import { ReportLetterhead } from "@/components/export/report-letterhead";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { leaseLists, type LeaseRow } from "@/lib/leases/lists";
import { Money } from "@/components/money";

/**
 * Expiry alerts, arrears report and uncollected units (FR-08 to FR-10),
 * within the user's scope. Worked out on every visit, so always current.
 */
export default async function LeasesPage() {
  const { allowed, db, user } = await pageAccess("leases:lists", "leases");
  if (!allowed) return <AccessDenied />;
  const today = todayInRiyadh();
  const { alerts, arrears, arrearsTotal, uncollected } = await leaseLists(db, today);
  const t = await getTranslations();
  const locale = await getLocale();
  const sar = (h: number) => <Money halalas={h} locale={locale} />;
  const showCases = can(user.role, "case:read");
  const card = "card panel";
  const th = "p-1 text-start font-normal text-gray-600";

  const where = (r: LeaseRow): ReactNode[] => [
    <td key="a" className="p-1" dir="ltr">
      <PeekLink kind="asset" id={r.assetId} href={`/assets/${r.assetId}`} className="link">
        {r.assetCode}
      </PeekLink>
    </td>,
    <td key="u" className="p-1" dir="ltr">
      {r.unitCode}
    </td>,
    <td key="t" className="p-1 print:hidden">
      <PeekLink
        kind="lease"
        id={r.leaseId}
        href={`/assets/${r.assetId}/units/${r.unitId}/leases/${r.leaseId}`}
        className="link"
      >
        {r.tenantName}
      </PeekLink>
    </td>,
  ];
  const whereHead = [
    <th key="a" className={th}>
      {t("leaseLists.asset")}
    </th>,
    <th key="u" className={th}>
      {t("leaseLists.unit")}
    </th>,
    <th key="t" className={`${th} print:hidden`}>
      {t("leases.tenantName")}
    </th>,
  ];
  const empty = (text: string) => <p className="text-sm text-gray-600">{text}</p>;

  return (
    <section data-testid="page-leases" className="flex flex-col gap-6">
      <ReportLetterhead
        db={db}
        userName={user.name}
        report="leases"
        title={t("leaseLists.title")}
        period={t("letterhead.asOf", { date: isolateDate(today) })}
        figures={[
          { label: t("letterhead.leases.arrears"), value: sar(arrearsTotal.total) },
          { label: t("letterhead.leases.overYear"), value: sar(arrearsTotal.over365) },
          { label: t("letterhead.leases.expiring"), value: alerts.length },
          { label: t("letterhead.leases.uncollected"), value: uncollected.length },
        ]}
      />
      <PageHeader
        title={t("leaseLists.title")}
        lead={t("leaseLists.asOf", { date: isolateDate(today) })}
        actions={can(user.role, "reports:export") && <ExportButtons excel="leases" />}
      />

      <div className={card} data-testid="alerts-list">
        <h2 className="panel-title">{t("leaseLists.alertsTitle")}</h2>
        <p className="panel-lead">{t("leaseLists.alertsNote")}</p>
        {alerts.length === 0 ? (
          empty(t("leaseLists.noAlerts"))
        ) : (
          <table className="data-table">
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
                <tr key={r.leaseId} data-testid="alert-row">
                  {where(r)}
                  <td className="p-1">{isolateDate(r.endDate)}</td>
                  <td className="p-1" data-testid="alert-state">
                    {r.state === "ended"
                      ? t("leaseLists.endedAgo", { days: -r.daysLeft })
                      : t("leaseLists.endsIn", { days: r.daysLeft })}
                  </td>
                  <td>
                    <ReviewBadge
                      status={r.reviewStatus}
                      label={t(`assets.reviewStatus.${r.reviewStatus}`)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className={card} data-testid="arrears-list">
        <h2 className="panel-title">{t("leaseLists.arrearsTitle")}</h2>
        <p className="panel-lead">{t("leaseLists.approvedOnly")}</p>
        {arrears.length === 0 ? (
          empty(t("leaseLists.noArrears"))
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                {whereHead}
                {(["upTo90", "upTo365", "over365", "total"] as const).map((k) => (
                  <th key={k} className={th}>
                    {t(`leases.ageing.${k}`)}
                  </th>
                ))}
                {showCases && <th className={`${th} print:hidden`} />}
              </tr>
            </thead>
            <tbody>
              {arrears.map((r) => (
                <tr key={r.leaseId} data-testid="arrears-row">
                  {where(r)}
                  <td className="p-1 whitespace-nowrap">{sar(r.ageing.upTo90)}</td>
                  <td className="p-1 whitespace-nowrap">{sar(r.ageing.upTo365)}</td>
                  <td className="p-1 whitespace-nowrap">{sar(r.ageing.over365)}</td>
                  <td className="p-1 font-semibold whitespace-nowrap" data-testid="arrears-total">
                    {sar(r.ageing.total)}
                  </td>
                  {showCases && (
                    <td className="p-1 whitespace-nowrap print:hidden">
                      <Link
                        href={`/cases/${r.leaseId}`}
                        className="link"
                        data-testid="arrears-case"
                      >
                        {t("cases.caseFile")}
                      </Link>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 font-semibold" data-testid="arrears-sum">
                <td className="p-1" colSpan={2}>
                  {t("leaseLists.total")}
                </td>
                <td className="p-1 print:hidden" />
                <td className="p-1 whitespace-nowrap">{sar(arrearsTotal.upTo90)}</td>
                <td className="p-1 whitespace-nowrap">{sar(arrearsTotal.upTo365)}</td>
                <td className="p-1 whitespace-nowrap">{sar(arrearsTotal.over365)}</td>
                <td className="p-1 whitespace-nowrap">{sar(arrearsTotal.total)}</td>
                {showCases && <td className="p-1 print:hidden" />}
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      <div className={card} data-testid="uncollected-list">
        <h2 className="panel-title">{t("leaseLists.uncollectedTitle")}</h2>
        <p className="panel-lead">{t("leaseLists.uncollectedNote")}</p>
        {uncollected.length === 0 ? (
          empty(t("leaseLists.noUncollected"))
        ) : (
          <table className="data-table">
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
                <tr key={r.leaseId} data-testid="uncollected-row">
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
