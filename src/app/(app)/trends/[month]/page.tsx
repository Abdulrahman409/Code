import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { monthLong, monthPath, percent } from "@/components/trends/format";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { MonthsByShareNote, ShareTag } from "@/components/shares/by-share-note";
import { shareLens, trendViewer } from "@/lib/shares/lens";
import { formatAmount } from "@/lib/leases/format";
import { filterQuery, parseMonth, readFilters, trendMonthReport } from "@/lib/snapshots/queries";

/**
 * One frozen month, property by property (after-pilot item 10). The
 * filters from the trends page carry over. A property whose records were
 * corrected after freezing is marked; its frozen figures stay as they were.
 */
export default async function TrendMonthPage(props: PageProps<"/trends/[month]">) {
  const { month: param } = await props.params;
  const { allowed, db, user } = await pageAccess("trends:read", "trends");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("trends");
  const ta = await getTranslations("assets");
  const locale = await getLocale();
  const month = parseMonth(param);
  const filters = readFilters(await props.searchParams);
  const viewer = trendViewer(user, await shareLens(user));
  const report = month ? await trendMonthReport(db, month, filters, viewer) : null;
  if (!month || !report) {
    await logPageDenied(user, "trends-month");
    return <AccessDenied />;
  }
  const query = filterQuery(filters);
  const { totals } = report;

  return (
    <section data-testid="page-trends-month" className="flex flex-col gap-6">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {monthLong(month, locale)}
            {report.rebuilt && <Badge>{t("rebuilt")}</Badge>}
          </span>
        }
        lead={t("monthLead")}
        actions={
          <Link href={`/trends${query}`} className="btn btn-secondary">
            {t("back")}
          </Link>
        }
      />
      <MonthsByShareNote show={report.byShare} />
      {report.properties.some((p) => p.changed) && (
        <p className="text-xs text-gray-600" data-testid="month-changed-note">
          {t("changedNote")}
        </p>
      )}
      <Panel title={t("byProperty")} flush testId="month-table">
        {report.properties.length === 0 ? (
          <p className="p-6 text-center text-sm text-gray-600">{t("noRows")}</p>
        ) : (
          <table className="data-table data-table-compact [&_td]:whitespace-nowrap [&_th]:!whitespace-normal [&_th]:align-bottom">
            <thead>
              <tr>
                <th>{t("code")}</th>
                <th>{t("type")}</th>
                <th>{t("owner")}</th>
                <th>{t("inSar", { label: t("due") })}</th>
                <th>{t("inSar", { label: t("collected") })}</th>
                <th>{t("let")}</th>
                <th>{t("inSar", { label: t("arrears") })}</th>
                <th>{t("inSar", { label: t("valueAtRisk") })}</th>
                <th>{t("inSar", { label: t("net") })}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {report.properties.map((p) => {
                const arrears = p.arrearsUpTo90 + p.arrearsUpTo365 + p.arrearsOver365;
                const net = p.incomeInMonth - p.expensesInMonth;
                return (
                  <tr
                    key={p.assetId}
                    data-testid="month-row"
                    data-code={p.code}
                    data-collected={p.rentCollected}
                    data-changed={p.changed ? "1" : "0"}
                  >
                    <td>
                      <Link
                        href={`/trends/${monthPath(month)}/${p.assetId}${query}`}
                        className="link"
                        dir="ltr"
                      >
                        <span className="code">{p.code}</span>
                      </Link>
                      <ShareTag share={p.share} />
                    </td>
                    <td>{ta(`types.${p.assetType}`)}</td>
                    <td className="min-w-32 !whitespace-normal">{p.ownerName}</td>
                    <td>{formatAmount(p.rentDue)}</td>
                    <td>{formatAmount(p.rentCollected)}</td>
                    <td>
                      <bdi dir="ltr">
                        {p.letUnitCount} / {p.unitCount}
                      </bdi>
                    </td>
                    <td>{formatAmount(arrears)}</td>
                    <td>{formatAmount(arrears + p.whiteLandFee + p.vacantFee)}</td>
                    <td className={net < 0 ? "text-red-700" : ""}>{formatAmount(net)}</td>
                    <td>
                      {p.changed && (
                        <Badge tone="warning" testId="month-row-changed">
                          {t("changedBadge")}
                        </Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>{t("total")}</td>
                <td>{formatAmount(totals.rentDue)}</td>
                <td>{formatAmount(totals.rentCollected)}</td>
                <td dir="ltr">{percent(totals.occupancy)}</td>
                <td>{formatAmount(totals.arrears)}</td>
                <td>{formatAmount(totals.valueAtRisk)}</td>
                <td>{formatAmount(totals.netInMonth)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        )}
      </Panel>
    </section>
  );
}
