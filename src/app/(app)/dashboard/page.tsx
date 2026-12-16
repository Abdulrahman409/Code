import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { StatusBadge } from "@/components/classification/status-badge";
import { PageHeader, Panel, Stat } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { ownerDashboard } from "@/lib/dashboard/owner";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";

/**
 * The owner page (Phase 8, FR-17): totals, unpaid rent, fees and the top ten
 * actions on one desktop screen. Rules: src/lib/dashboard/owner.ts.
 */
export default async function DashboardPage() {
  const { allowed, db } = await pageAccess("dashboard:read", "dashboard");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("dashboard");
  const tc = await getTranslations("classification");
  const locale = await getLocale();
  const today = todayInRiyadh();
  const d = await ownerDashboard(db, today);
  const sar = (halalas: number) => formatSar(halalas, locale);
  const letPercent = d.units === 0 ? null : Math.floor((d.letUnits / d.units) * 100);

  return (
    <section data-testid="page-dashboard" className="flex flex-col gap-3">
      <PageHeader title={t("title")} lead={t("lead", { date: isolateDate(today) })} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          compact
          label={t("totalAssets")}
          value={d.assetCount}
          testId="approved-count"
          note={t("byType", d.byType)}
        />
        <Stat
          compact
          label={t("marketValue")}
          value={<span dir="ltr">{sar(d.valueHalalas)}</span>}
          testId="market-value"
          note={
            d.missingValue > 0 ? (
              <span className="text-amber-800" data-testid="missing-value">
                {t("missingValue", { count: d.missingValue })}
              </span>
            ) : undefined
          }
        />
        <Stat
          compact
          label={t("occupancy")}
          value={t("letOf", { let: d.letUnits, total: d.units })}
          testId="units-let"
          note={letPercent === null ? t("noUnits") : t("letPercent", { percent: letPercent })}
        />
        <Stat
          compact
          label={t("pendingAssets")}
          value={d.awaitingApproval}
          testId="pending-count"
          note={t("pendingNote")}
        />
        <Stat
          compact
          label={t("losses")}
          value={<span dir="ltr">{sar(d.arrearsHalalas)}</span>}
          testId="losses"
          note={t("lossesNote")}
        />
        <Stat
          compact
          label={t("whiteLandFees")}
          value={<span dir="ltr">{sar(d.whiteLandFeeHalalas)}</span>}
          testId="white-land-fees"
          note={t("yearly")}
        />
        <Stat
          compact
          label={t("vacantFees")}
          value={<span dir="ltr">{sar(d.vacantFeeHalalas)}</span>}
          testId="vacant-fees"
          note={t("estimate")}
        />
        <Stat
          compact
          label={t("atRisk")}
          value={<span dir="ltr">{sar(d.atRiskHalalas)}</span>}
          testId="at-risk"
          note={t("atRiskNote")}
        />
      </div>

      <Panel
        flush
        title={t("topActions")}
        actions={
          <Link href="/classification" className="link text-sm">
            {tc("seeAll")}
          </Link>
        }
      >
        {d.topActions.length === 0 ? (
          <p className="p-5 text-sm text-gray-600" data-testid="no-actions">
            {t("noActions")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table data-table-compact" data-testid="top-actions">
              <thead>
                <tr>
                  <th>{tc("rank")}</th>
                  <th>{tc("asset")}</th>
                  <th>{tc("owner")}</th>
                  <th>{tc("status")}</th>
                  <th>{tc("action")}</th>
                  <th>{tc("valueAtRisk")}</th>
                </tr>
              </thead>
              <tbody>
                {d.topActions.map((a, i) => (
                  <tr key={a.assetId} data-testid="top-action" data-code={a.code}>
                    <td>{i + 1}</td>
                    <td>
                      <Link href={`/assets/${a.assetId}`} className="link" dir="ltr">
                        {a.code}
                      </Link>
                    </td>
                    <td>{a.ownerName}</td>
                    <td>
                      <StatusBadge status={a.status} />
                    </td>
                    <td>{a.proposedAction ?? tc("unclassified")}</td>
                    <td dir="ltr" className="font-medium">
                      {sar(a.valueAtRiskHalalas)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </section>
  );
}
