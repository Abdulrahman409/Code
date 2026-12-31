import { PeekLink } from "@/components/peek/peek-link";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { StatusBadge } from "@/components/classification/status-badge";
import { TypeIcon } from "@/components/asset-type";
import { FlowFigure } from "@/components/flow-figure";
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
import { PlotMark } from "@/components/ui";

/**
 * The owner page (Phase 8, FR-17): what is at risk, where it comes from, and
 * the ten assets to act on first, on one desktop screen.
 * Rules: src/lib/dashboard/owner.ts.
 *
 * Design: two figures lead and are never added together: arrears due (money
 * already owed) and expected yearly fees (an estimate). The brand colour
 * marks only the unpaid rent and the ranking bars; everything else is grey,
 * so the eye lands on the loss first.
 */
export default async function DashboardPage() {
  const { allowed, db, user } = await pageAccess("dashboard:read", "dashboard");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("dashboard");
  const tl = await getTranslations("letterhead");
  const tc = await getTranslations("classification");
  const tcm = await getTranslations("compliance");
  const ta = await getTranslations("assets");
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
  // The largest band of unpaid rent carries the brand colour.
  const leadCause = d.causes.find((c) => c.cause.startsWith("rent") && c.halalas > 0)?.cause;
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
          { label: tl("dashboard.arrears"), value: sar(d.arrearsHalalas) },
          { label: tl("dashboard.fees"), value: sar(d.feesHalalas) },
          { label: tl("dashboard.value"), value: sar(d.valueHalalas) },
          {
            label: tl("dashboard.occupancy"),
            value: d.units === 0 ? t("noUnits") : t("letOf", { let: d.letUnits, total: d.units }),
          },
        ]}
      />
      <ByShareNote lens={lens} />
      {/* On a phone the two parts join the page column, so the export buttons go to its foot. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-3 max-sm:contents">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="page-title" data-testid="greeting">
            {t(greeting, { name: user.name })}
          </h1>
          <p className="text-sm text-gray-600" data-testid="today">
            {t("today", dates)}
          </p>
          {d.awaitingApproval > 0 && (
            <Link href="/review" className="link tap text-sm underline" data-testid="pending-count">
              {t("pending", { count: d.awaitingApproval })}
            </Link>
          )}
        </div>
        <div className="flex items-center gap-3 max-sm:order-last" data-testid="page-exports">
          {can(user.role, "reports:export") && <ExportButtons excel="dashboard" />}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card flex flex-col p-5 lg:col-span-2">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <h2 className="card-title">{t("byCause")}</h2>
            <dl className="flex flex-wrap gap-x-8 gap-y-2" data-testid="headline">
              <div>
                <dt className="text-xs text-gray-600">{t("arrearsDue")}</dt>
                <dd className="text-[1.75rem] leading-[1.2] font-semibold tracking-tight text-brand tabular-nums">
                  <FlowFigure
                    value={d.arrearsHalalas}
                    kind="sar"
                    locale={locale}
                    testId="arrears-due"
                  />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-gray-600">{t("feesExpected")}</dt>
                <dd className="text-[1.75rem] leading-[1.2] font-semibold tracking-tight text-gray-800 tabular-nums">
                  <FlowFigure
                    value={d.feesHalalas}
                    kind="sar"
                    locale={locale}
                    testId="fees-expected"
                  />
                </dd>
              </div>
            </dl>
          </div>
          <ul className="mt-2 flex flex-col gap-2.5 sm:gap-0.5" data-testid="causes">
            {d.causes.map((c) => {
              const lead = c.cause === leadCause;
              return (
                <li
                  key={c.cause}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[11rem_1fr_8.5rem]"
                  data-testid="cause"
                  data-cause={c.cause}
                >
                  <span className={lead ? "font-semibold text-gray-900" : "text-gray-600"}>
                    {t(`causes.${c.cause}`)}
                  </span>
                  <span
                    className="order-last col-span-2 h-1.5 sm:order-none sm:col-span-1 sm:h-2.5"
                    aria-hidden
                  >
                    {c.halalas > 0 && (
                      <span
                        className={`bar block h-full min-w-0.5 rounded-sm ${lead ? "bg-brand" : "bg-gray-300"}`}
                        style={{ width: `${(c.halalas / biggest) * 100}%` }}
                      />
                    )}
                  </span>
                  <span
                    dir="ltr"
                    className={`text-end tabular-nums ${lead ? "font-semibold text-brand" : c.halalas > 0 ? "text-gray-800" : "text-gray-600 [&_.currency]:opacity-100"}`}
                    data-testid="cause-amount"
                  >
                    {sar(c.halalas)}
                  </span>
                </li>
              );
            })}
          </ul>
          <details className="mt-auto pt-2 text-xs text-gray-600" data-testid="how-calculated">
            <summary className="cursor-pointer">
              {t("footnote")} <span className="link underline">{t("howCalculated")}</span>
            </summary>
            <ul className="mt-1.5 flex list-disc flex-col gap-1 ps-4">
              {(["arrears", "whiteLand", "vacant", "apart"] as const).map((k) => (
                <li key={k}>{t(`how.${k}`)}</li>
              ))}
            </ul>
          </details>
        </div>

        <div className="card flex flex-col p-5">
          <h2 className="sr-only">{t("portfolio")}</h2>
          <div className="flex flex-col gap-2 text-sm">
            <dl className="flex items-baseline justify-between gap-2">
              <dt className="text-gray-600">{t("totalAssets")}</dt>
              <dd className="text-lg font-semibold text-gray-900 tabular-nums">
                <FlowFigure value={d.assetCount} locale={locale} testId="approved-count" />
              </dd>
            </dl>
            <ul className="-mt-1 grid grid-cols-2 gap-2" aria-label={t("byType", groups)}>
              {TYPE_GROUPS.map((type) => (
                <li
                  key={type}
                  className={`flex flex-wrap items-center gap-1.5 rounded-md border border-line-soft bg-gray-50 px-1.5 py-1 text-xs text-gray-600 ${type === "BUILDING" ? "col-span-2" : ""}`}
                  data-testid="type-tile"
                  data-type={type}
                >
                  <TypeIcon type={type} size="sm" />
                  <span>
                    {t.rich(`typeCount.${type}`, {
                      count: groups[type],
                      n: (chunks) => (
                        <span className="text-sm font-semibold text-gray-900 tabular-nums">
                          {chunks}
                        </span>
                      ),
                    })}
                  </span>
                  {type === "BUILDING" && groups.restHouses > 0 && (
                    <span data-testid="rest-house-share">
                      {t("restHousesOf", { count: groups.restHouses })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <dl className="flex items-baseline justify-between gap-2">
              <dt className="text-gray-600">{t("marketValue")}</dt>
              <dd className="font-semibold text-gray-900 tabular-nums">
                <FlowFigure
                  value={d.valueHalalas}
                  kind="sar"
                  locale={locale}
                  testId="market-value"
                />
              </dd>
            </dl>
            {d.missingValue > 0 && (
              <p className="-mt-2 text-xs text-amber-800" data-testid="missing-value">
                {t("missingValue", { count: d.missingValue })}
              </p>
            )}
            <div>
              <dl className="flex items-baseline justify-between gap-2">
                <dt className="text-gray-600">{t("occupancy")}</dt>
                <dd className="text-gray-900 tabular-nums" data-testid="units-let">
                  {d.units === 0 ? t("noUnits") : t("letOf", { let: d.letUnits, total: d.units })}
                </dd>
              </dl>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-sm bg-gray-200" aria-hidden>
                <div className="bar h-full bg-gray-500" style={{ width: `${letShare}%` }} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line px-5 py-3">
          <h2 className="card-title" id="top-actions-title">
            {t("topActions")}
          </h2>
          <div className="flex flex-wrap items-baseline gap-x-4">
            {cc && complianceDue > 0 && (
              <Link
                href="/compliance"
                className={`tap text-sm underline underline-offset-2 ${cc.expired + cc.missing > 0 ? "text-red-700" : "text-amber-800"}`}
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
                className="tap text-sm text-amber-800 underline underline-offset-2"
                data-testid="decline-count"
              >
                {t("declines", { count: declining })}
              </Link>
            )}
            <Link href="/classification" className="link tap text-sm underline">
              {tc("seeAll")}
            </Link>
          </div>
        </div>
        {d.topActions.length === 0 ? (
          <p className="flex items-center gap-3 p-5 text-sm text-gray-600" data-testid="no-actions">
            <PlotMark className="size-9" />
            <span>
              {d.assetCount === 0 ? (
                <>
                  {t("noAssets")}{" "}
                  <Link
                    href={d.awaitingApproval > 0 ? "/review" : "/assets"}
                    className="link tap underline"
                  >
                    {t(d.awaitingApproval > 0 ? "noAssetsReview" : "noAssetsRegister")}
                  </Link>
                </>
              ) : (
                t("noActions")
              )}
            </span>
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table
              className="data-table data-table-compact data-table-still"
              data-testid="top-actions"
              aria-labelledby="top-actions-title"
            >
              <thead>
                <tr>
                  <th scope="col" className="hidden w-8 sm:table-cell" aria-label={tc("rankLabel")}>
                    {tc("rank")}
                  </th>
                  <th scope="col">{tc("asset")}</th>
                  {manyOwners && (
                    <th scope="col" className="hidden sm:table-cell">
                      {tc("owner")}
                    </th>
                  )}
                  <th scope="col">{tc("status")}</th>
                  <th scope="col" className="hidden sm:table-cell">
                    {tc("action")}
                  </th>
                  <th scope="col" className="text-end! sm:w-64">
                    {tc("valueAtRisk")}
                  </th>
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
                        className="link tap"
                      >
                        <span data-testid="top-action-name">
                          {a.name ??
                            [ta(`types.${a.type}`), a.district].filter(Boolean).join(" · ")}
                        </span>{" "}
                        <span dir="ltr" className="code text-xs font-normal text-gray-600">
                          {a.code}
                        </span>
                      </PeekLink>
                      <ShareTag share={a.share} />
                      {manyOwners && (
                        <span className="block text-xs text-gray-600 sm:hidden">{a.ownerName}</span>
                      )}
                      {/* On a phone the action column is folded under the name. */}
                      <p
                        className="mt-0.5 text-xs text-gray-600 sm:hidden"
                        data-testid="row-action"
                      >
                        {a.proposedAction ?? tc("unclassified")}
                      </p>
                    </td>
                    {manyOwners && <td className="hidden sm:table-cell">{a.ownerName}</td>}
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
                            className="bar h-full min-w-0.5 rounded-sm bg-brand/70"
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
