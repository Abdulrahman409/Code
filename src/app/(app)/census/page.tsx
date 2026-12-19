import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader, Panel, ReviewBadge } from "@/components/ui";
import { ExportButtons } from "@/components/export/export-buttons";
import { ReportLetterhead } from "@/components/export/report-letterhead";
import { todayInRiyadh } from "@/lib/leases/dates";
import { isolateDate } from "@/lib/leases/format";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";

const ORDER = ["DRAFT", "PENDING", "RETURNED", "APPROVED"];

export default async function CensusPage() {
  const { allowed, db, user } = await pageAccess("census:read", "census");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const today = todayInRiyadh();
  const groups = await db.asset.groupBy({ by: ["reviewStatus"], _count: { _all: true } });
  const total = groups.reduce((sum, g) => sum + g._count._all, 0);
  const count = (...statuses: string[]) =>
    groups.filter((g) => statuses.includes(g.reviewStatus)).reduce((n, g) => n + g._count._all, 0);
  const sorted = [...groups].sort(
    (a, b) => ORDER.indexOf(a.reviewStatus) - ORDER.indexOf(b.reviewStatus),
  );
  return (
    <section data-testid="page-census" className="flex flex-col gap-6">
      <ReportLetterhead
        db={db}
        userName={user.name}
        report="census"
        title={t("census.title")}
        period={t("letterhead.asOf", { date: isolateDate(today) })}
        figures={[
          { label: t("letterhead.census.all"), value: total },
          { label: t("letterhead.census.approved"), value: count("APPROVED") },
          { label: t("letterhead.census.inReview"), value: count("DRAFT", "PENDING") },
          { label: t("letterhead.census.returned"), value: count("RETURNED") },
        ]}
      />
      <PageHeader
        title={t("census.title")}
        lead={t("census.note")}
        actions={can(user.role, "reports:export") && <ExportButtons excel="census" />}
      />
      <Panel title={t("census.byStatus")} flush>
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("register.status")}</th>
              <th>{t("census.count")}</th>
              <th className="w-1/2">{t("census.share")}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((g) => {
              const share = total === 0 ? 0 : Math.round((g._count._all / total) * 100);
              return (
                <tr key={g.reviewStatus}>
                  <td>
                    <ReviewBadge
                      status={g.reviewStatus}
                      label={t(`assets.reviewStatus.${g.reviewStatus}`)}
                    />
                  </td>
                  <td>{g._count._all}</td>
                  <td>
                    <div className="flex items-center gap-3">
                      <div className="h-2 flex-1 rounded-sm bg-gray-100">
                        <div
                          className="bar h-2 rounded-sm bg-brand"
                          style={{ width: `${share}%` }}
                        />
                      </div>
                      <span className="w-10 text-xs text-gray-600">{share}%</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td>{t("census.total")}</td>
              <td>{total}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </Panel>
    </section>
  );
}
