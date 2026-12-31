import { PeekLink } from "@/components/peek/peek-link";
import { CityFilter, cityParam } from "@/components/city-filter";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { StatusBadge } from "@/components/classification/status-badge";
import { PageHeader, Panel, Stat } from "@/components/ui";
import { ExportButtons } from "@/components/export/export-buttons";
import { ReportLetterhead } from "@/components/export/report-letterhead";
import { cityName } from "@/lib/cities/list";
import { ByShareNote, ShareTag } from "@/components/shares/by-share-note";
import { shareLens } from "@/lib/shares/lens";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { classificationReport } from "@/lib/classification/service";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { Money } from "@/components/money";
import { FilterReveal } from "@/components/filter-reveal";
import { FlowFigure } from "@/components/flow-figure";

/**
 * Classification (Phase 7 step 4, FR-14 and FR-15): every approved asset with
 * its status and proposed action, ranked by value at risk.
 * Rules: src/lib/classification/rules.ts.
 */
export default async function ClassificationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { allowed, db, user } = await pageAccess("reports:read", "classification");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("classification");
  const tl = await getTranslations("letterhead");
  const locale = await getLocale();
  const today = todayInRiyadh();
  const lens = await shareLens(user);
  const full = await classificationReport(db, today, undefined, lens);
  // City filter (item 13): the list and its totals follow the city shown.
  const city = cityParam(await searchParams);
  const assets = city ? full.assets.filter((a) => a.city === city) : full.assets;
  const report = {
    ...full,
    assets,
    unclassified: assets.filter((a) => a.status === null).length,
  };
  const sar = (halalas: number) => <Money halalas={halalas} locale={locale} />;
  const total = report.assets.reduce((sum, a) => sum + a.valueAtRiskHalalas, 0);

  return (
    <section data-testid="page-classification" className="flex flex-col gap-6">
      <ReportLetterhead
        db={db}
        userName={user.name}
        report="classification"
        title={t("title")}
        period={tl(city ? "asOfIn" : "asOf", {
          date: isolateDate(today),
          city: city ? cityName(city, locale) : "",
        })}
        figures={[
          {
            label: tl("classification.classified"),
            value: report.assets.length - report.unclassified,
          },
          { label: tl("classification.atRisk"), value: sar(total) },
          { label: tl("classification.unclassified"), value: report.unclassified },
          { label: tl("classification.awaiting"), value: report.awaitingApproval },
        ]}
      />
      <PageHeader
        title={t("title")}
        lead={t("lead", { date: isolateDate(today) })}
        actions={can(user.role, "reports:export") && <ExportButtons excel="classification" />}
      />
      <ByShareNote lens={lens} />

      <CityFilter action="/classification" cities={full.assets.map((a) => a.city)} city={city} />

      {report.ruleCount === 0 && (
        <div role="alert" className="card p-4 text-sm text-red-800" data-testid="no-rules">
          {t("noRules")}
        </div>
      )}

      <FilterReveal filter={city ?? ""}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Stat
            label={t("approvedCount")}
            value={
              <FlowFigure
                value={report.assets.length}
                locale={locale}
                testId="classification-count"
              />
            }
          />
          <Stat
            label={t("totalAtRisk")}
            value={
              <FlowFigure
                value={total}
                kind="sar"
                locale={locale}
                testId="classification-total-figure"
              />
            }
            testId="classification-total"
          />
        </div>

        {(report.awaitingApproval > 0 || report.unclassified > 0) && (
          <div className="flex flex-col gap-1 text-sm text-gray-600">
            {report.awaitingApproval > 0 && (
              <p>{t("awaitingNote", { count: report.awaitingApproval })}</p>
            )}
            {report.unclassified > 0 && (
              <p className="text-red-800" data-testid="unclassified-note">
                {t("unclassifiedNote", { count: report.unclassified })}
              </p>
            )}
          </div>
        )}

        {report.assets.length === 0 ? (
          <div className="card p-8 text-center text-sm text-gray-600">{t("empty")}</div>
        ) : (
          <Panel flush>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t("rank")}</th>
                    <th>{t("asset")}</th>
                    <th>{t("owner")}</th>
                    <th>{t("status")}</th>
                    <th>{t("action")}</th>
                    <th>{t("arrears")}</th>
                    <th>{t("fees")}</th>
                    <th>{t("valueAtRisk")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.assets.map((a, i) => (
                    <tr
                      key={a.assetId}
                      data-testid="classified-asset"
                      data-code={a.code}
                      data-status={a.status ?? "NONE"}
                    >
                      <td>{i + 1}</td>
                      <td>
                        <PeekLink
                          kind="asset"
                          id={a.assetId}
                          href={`/assets/${a.assetId}`}
                          className="link"
                          dir="ltr"
                        >
                          <span className="code">{a.code}</span>
                        </PeekLink>
                        <ShareTag share={a.share} />
                      </td>
                      <td>{a.ownerName}</td>
                      <td>
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="min-w-48">{a.proposedAction ?? "—"}</td>
                      <td dir="ltr">{sar(a.arrearsHalalas)}</td>
                      <td dir="ltr">{sar(a.feesHalalas)}</td>
                      <td dir="ltr" className="font-medium" data-testid="value-at-risk">
                        {sar(a.valueAtRiskHalalas)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}
      </FilterReveal>
    </section>
  );
}
