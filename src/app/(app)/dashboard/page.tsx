import { PeekLink } from "@/components/peek/peek-link";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { StatusBadge } from "@/components/classification/status-badge";
import { TypeIcon } from "@/components/asset-type";
import { CountUp } from "@/components/count-up";
import { ExportButtons } from "@/components/export/export-buttons";
import { ReportLetterhead } from "@/components/export/report-letterhead";
import { ByShareNote, ShareTag } from "@/components/shares/by-share-note";
import { shareLens, trendViewer } from "@/lib/shares/lens";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { complianceAlerts } from "@/lib/compliance/queries";
import { compareReport } from "@/lib/compare/queries";
import { ownerDashboard } from "@/lib/dashboard/owner";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate, longDates, riyadhHour } from "@/lib/leases/format";
import { groupCounts, TYPE_GROUPS } from "@/lib/register/constants";
import { Money } from "@/components/money";

/**
 * The owner page (Phase 8, FR-17): what is at risk, where it comes from, and
 * the ten assets to act on first, on one desktop screen.
 * Rules: src/lib/dashboard/owner.ts.
 *
 * Design: one figure leads (total at risk). The brand colour marks only the
 * money already lost (unpaid rent) and the ranking bars; everything else is
 * grey, so the eye lands on the loss first.
 */
export default async function DashboardPage() {
  const { allowed, db, user } = await pageAccess("dashboard:read", "dashboard");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("dashboard");
  const tl = await getTranslations("letterhead");
  const tc = await getTranslations("classification");
  const tcm = await getTranslations("compliance");
  const locale = await getLocale();
  const today = todayInRiyadh();
  const lens = await shareLens(user);
  const [d, compliance, compare] = await Promise.all([
    ownerDashboard(db, today, lens),
    can(user.role, "compliance:read") ? complianceAlerts(db, today) : Promise.resolve(null),
    can(user.role, "trends:read")
      ? compareReport(db, trendViewer(user, lens))
      : Promise.resolve(null),
  ]);
  // Properties with a decline alert in the latest frozen month (item 6).
  const declining = new Set(compare?.alerts.map((a) => a.assetId) ?? []).size;
  const cc = compliance?.counts;
  const complianceDue = cc ? cc.expired + cc.missing + cc.dueSoon : 0;
  const groups = groupCounts(d.byType);
  const sar = (halalas: number) => <Money halalas={halalas} locale={locale} />;

  const biggest = d.causes[0].halalas;
  const letShare = d.units === 0 ? 0 : (d.letUnits / d.units) * 100;
  const topRisk = d.topActions[0]?.valueAtRiskHalalas ?? 0;
  const manyOwners = new Set(d.topActions.map((a) => a.ownerName)).size > 1;
  const dates = longDates(today, locale);
  const greeting = riyadhHour() < 12 ? "greetingMorning" : "greetingEvening";

  return (
    <section data-testid="page-dashboard" className="flex flex-col gap-4">
      <ReportLetterhead
        db={db}
        userName={user.name}
        report="dashboard"
        title={t("title")}
        period={tl("asOf", { date: isolateDate(today) })}
        figures={[
          { label: tl("dashboard.atRisk"), value: sar(d.atRiskHalalas) },
          { label: tl("dashboard.assets"), value: d.assetCount },
          { label: tl("dashboard.value"), value: sar(d.valueHalalas) },
          {
            label: tl("dashboard.occupancy"),
            value: d.units === 0 ? t("noUnits") : t("letOf", { let: d.letUnits, total: d.units }),
          },
        ]}
      />
      <ByShareNote lens={lens} />
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="page-title" data-testid="greeting">
            {t(greeting, { name: user.name })}
          </h1>
          <p className="text-sm text-gray-600" data-testid="today">
            {t("today", dates)}
          </p>
          {d.awaitingApproval > 0 && (
            <Link href="/review" className="link text-sm" data-testid="pending-count">
              {t("pending", { count: d.awaitingApproval })}
            </Link>
          )}
        </div>
        <div className="flex items-center gap-3">
          {can(user.role, "reports:export") && <ExportButtons excel="dashboard" />}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card flex flex-col p-5 lg:col-span-2">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
            <div>
              <h2 className="card-title">{t("byCause")}</h2>
              <p className="text-xs text-gray-500">{t("atRisk")}</p>
            </div>
            <p className="text-3xl font-semibold text-gray-900 tabular-nums">
              <CountUp value={d.atRiskHalalas} kind="sar" locale={locale} testId="at-risk" />
            </p>
          </div>
          <ul className="mt-3 flex flex-col gap-2.5 sm:gap-1" data-testid="causes">
            {d.causes.map((c, i) => {
              const lead = i === 0 && c.halalas > 0;
              const share = d.atRiskHalalas === 0 ? 0 : (c.halalas / d.atRiskHalalas) * 100;
              return (
                <li
                  key={c.cause}
                  className="grid grid-cols-[1fr_auto_2.5rem] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[11rem_1fr_8.5rem_2.5rem]"
                  data-testid="cause"
                  data-cause={c.cause}
                >
                  <span className={lead ? "font-semibold text-gray-900" : "text-gray-600"}>
                    {t(`causes.${c.cause}`)}
                  </span>
                  <span
                    className="order-last col-span-3 h-1.5 sm:order-none sm:col-span-1 sm:h-2.5"
                    aria-hidden
                  >
                    {c.halalas > 0 && (
                      <span
                        className={`bar block h-full rounded-sm ${lead ? "bg-brand" : "bg-gray-300"}`}
                        style={{ width: `${(c.halalas / biggest) * 100}%` }}
                      />
                    )}
                  </span>
                  <span
                    dir="ltr"
                    className={`text-end tabular-nums ${lead ? "font-semibold text-brand" : c.halalas > 0 ? "text-gray-800" : "text-gray-500"}`}
                    data-testid="cause-amount"
                  >
                    {sar(c.halalas)}
                  </span>
                  <span className="text-end text-xs text-gray-500 tabular-nums">
                    {c.halalas > 0 && <span dir="ltr">{Math.round(share)}%</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-auto pt-2 text-xs text-gray-500">{t("footnote")}</p>
        </div>

        <div className="card flex flex-col p-5">
          <dl className="flex flex-col gap-2 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-gray-600">{t("totalAssets")}</dt>
              <dd className="text-lg font-semibold text-gray-900 tabular-nums">
                <CountUp value={d.assetCount} locale={locale} testId="approved-count" />
              </dd>
            </div>
            <ul className="-mt-1 grid grid-cols-2 gap-2" aria-label={t("byType", groups)}>
              {TYPE_GROUPS.map((type) => (
                <li
                  key={type}
                  className={`flex flex-wrap items-center gap-1.5 rounded-md border border-line-soft bg-gray-50 px-1.5 py-1 text-xs text-gray-600 ${type === "BUILDING" ? "col-span-2" : ""}`}
                  data-testid="type-tile"
                  data-type={type}
                >
                  <TypeIcon type={type} size="sm" />
                  <span className="text-sm font-semibold text-gray-900 tabular-nums">
                    {groups[type]}
                  </span>
                  {t(`types.${type}`)}
                  {type === "BUILDING" && groups.restHouses > 0 && (
                    <span className="text-gray-500" data-testid="rest-house-share">
                      {t("restHousesOf", { count: groups.restHouses })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-gray-600">{t("marketValue")}</dt>
              <dd className="font-semibold text-gray-900 tabular-nums">
                <CountUp value={d.valueHalalas} kind="sar" locale={locale} testId="market-value" />
              </dd>
            </div>
            {d.missingValue > 0 && (
              <p className="-mt-2 text-xs text-amber-800" data-testid="missing-value">
                {t("missingValue", { count: d.missingValue })}
              </p>
            )}
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-gray-600">{t("occupancy")}</dt>
                <dd className="text-gray-900 tabular-nums" data-testid="units-let">
                  {d.units === 0 ? t("noUnits") : t("letOf", { let: d.letUnits, total: d.units })}
                </dd>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-sm bg-gray-200" aria-hidden>
                <div className="bar h-full bg-gray-500" style={{ width: `${letShare}%` }} />
              </div>
            </div>
          </dl>
        </div>
      </div>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line px-5 py-3">
          <h2 className="card-title">{t("topActions")}</h2>
          <div className="flex flex-wrap items-baseline gap-x-4">
            {cc && complianceDue > 0 && (
              <Link
                href="/compliance"
                className={`text-sm underline-offset-2 hover:underline ${cc.expired + cc.missing > 0 ? "text-red-700" : "text-amber-800"}`}
                data-testid="compliance-count"
              >
                {t("compliance")}{" "}
                {(["expired", "missing", "dueSoon"] as const)
                  .filter((k) => cc[k] > 0)
                  .map((k) => `${cc[k]} ${tcm(`counts.${k}`)}`)
                  .join(locale === "ar" ? "، " : ", ")}
              </Link>
            )}
            {declining > 0 && (
              <Link
                href="/compare"
                className="text-sm text-amber-800 underline-offset-2 hover:underline"
                data-testid="decline-count"
              >
                {t("declines", { count: declining })}
              </Link>
            )}
            <Link href="/classification" className="link text-sm">
              {tc("seeAll")}
            </Link>
          </div>
        </div>
        {d.topActions.length === 0 ? (
          <p className="p-5 text-sm text-gray-600" data-testid="no-actions">
            {t("noActions")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table data-table-compact" data-testid="top-actions">
              <thead>
                <tr>
                  <th className="hidden w-8 sm:table-cell">{tc("rank")}</th>
                  <th>{tc("asset")}</th>
                  {manyOwners && <th>{tc("owner")}</th>}
                  <th>{tc("status")}</th>
                  <th className="hidden sm:table-cell">{tc("action")}</th>
                  <th className="sm:w-64">{tc("valueAtRisk")}</th>
                </tr>
              </thead>
              <tbody>
                {d.topActions.map((a, i) => (
                  <tr key={a.assetId} data-testid="top-action" data-code={a.code}>
                    <td className="hidden text-gray-500 sm:table-cell">{i + 1}</td>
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
                    {manyOwners && <td>{a.ownerName}</td>}
                    <td>
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="hidden sm:table-cell">
                      {a.proposedAction ?? tc("unclassified")}
                    </td>
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="hidden h-2 flex-1 sm:block" aria-hidden>
                          <div
                            className="bar h-full rounded-sm bg-brand/70"
                            style={{ width: `${(a.valueAtRiskHalalas / topRisk) * 100}%` }}
                          />
                        </div>
                        <span
                          dir="ltr"
                          className="ms-auto text-end whitespace-nowrap tabular-nums sm:w-32"
                        >
                          {sar(a.valueAtRiskHalalas)}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
