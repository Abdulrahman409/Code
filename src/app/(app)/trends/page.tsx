import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { cityName } from "@/lib/cities/list";
import { AccessDenied } from "@/components/access-denied";
import { MonthChart, type ChartMonth } from "@/components/trends/month-chart";
import { TrendFilterBar } from "@/components/trends/filter-bar";
import {
  compactSar,
  monthLong,
  monthPath,
  monthShort,
  percent,
  pointChange,
} from "@/components/trends/format";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { MonthsByShareNote } from "@/components/shares/by-share-note";
import { shareLens, trendViewer } from "@/lib/shares/lens";
import { formatAmount, formatSar } from "@/lib/leases/format";
import { filterQuery, readFilters, trendsReport } from "@/lib/snapshots/queries";
import { Money } from "@/components/money";

/**
 * Monthly trends (after-pilot item 10, decided 18 December 2026): the last
 * twelve frozen months for the properties the user can see, with filters,
 * the rebuilt label and a note where records were corrected after freezing.
 */
export default async function TrendsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { allowed, db, user } = await pageAccess("trends:read", "trends");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("trends");
  const ta = await getTranslations("assets");
  const locale = await getLocale();
  const filters = readFilters(await props.searchParams);
  const report = await trendsReport(db, filters, trendViewer(user, await shareLens(user)));
  const query = filterQuery(filters);
  const months = report.months;
  const latest = months.at(-1);
  const previous = months.at(-2);
  const sar = (h: number) => <Money halalas={h} locale={locale} />;

  const chartMonths: ChartMonth[] = months.map((m, i) => ({
    month: m.month,
    label: monthShort(m.month, locale, i === 0 || m.month.slice(5, 7) === "01"),
    long: monthLong(m.month, locale),
    href: `/trends/${monthPath(m.month)}${query}`,
    rebuilt: m.rebuilt,
  }));
  const chart = {
    months: chartMonths,
    rebuiltLabel: t("rebuilt"),
  };
  const money = { axis: t("axisSar"), format: compactSar };
  const pct = { axis: t("axisPercent"), format: (v: number) => percent(v), max: 100 };
  const anyRebuilt = months.some((m) => m.rebuilt);
  const anyChanged = months.some((m) => m.changed > 0);
  const empty = months.length > 0 && months.every((m) => m.totals.properties === 0);

  return (
    <section data-testid="page-trends" className="flex flex-col gap-6">
      <PageHeader title={t("title")} lead={t("lead")} />
      <MonthsByShareNote show={report.byShare} />

      {months.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-gray-600" data-testid="trends-empty">
            {t("empty")}
          </p>
        </Panel>
      ) : (
        <>
          <TrendFilterBar
            filters={filters}
            options={{
              cities: report.options.cities.map((o) => ({
                value: o.value,
                label: cityName(o.value, locale),
              })),
              districts: report.options.districts,
              owners: report.options.owners,
              types: report.options.types.map((o) => ({
                value: o.value,
                label: ta(`types.${o.value}`),
              })),
              agents: report.options.agents,
            }}
            labels={{
              filters: t("filters"),
              city: t("city"),
              district: t("district"),
              owner: t("owner"),
              type: t("type"),
              agent: t("agent"),
              all: t("all"),
              apply: t("apply"),
              clear: t("clear"),
            }}
          />

          {latest && (
            <div>
              <p className="mb-2 text-sm text-gray-600" data-testid="trends-latest">
                {t("latest", { month: monthLong(latest.month, locale) })}
              </p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Kpi
                  testId="kpi-collection"
                  label={t("collectionRate")}
                  value={percent(latest.totals.collectionRate)}
                  change={pointChange(
                    latest.totals.collectionRate,
                    previous?.totals.collectionRate ?? null,
                  )}
                  points
                  t={t}
                />
                <Kpi
                  testId="kpi-occupancy"
                  label={t("occupancy")}
                  value={percent(latest.totals.occupancy)}
                  change={pointChange(latest.totals.occupancy, previous?.totals.occupancy ?? null)}
                  points
                  t={t}
                />
                <Kpi
                  testId="kpi-risk"
                  label={t("valueAtRisk")}
                  value={formatSar(latest.totals.valueAtRisk, locale)}
                  change={
                    previous
                      ? signed(latest.totals.valueAtRisk - previous.totals.valueAtRisk, (h) =>
                          formatSar(h, locale),
                        )
                      : null
                  }
                  t={t}
                />
                <Kpi
                  testId="kpi-yield"
                  label={t("yield")}
                  value={percent(latest.totals.yieldOnValue, 2)}
                  change={pointChange(
                    latest.totals.yieldOnValue,
                    previous?.totals.yieldOnValue ?? null,
                  )}
                  points
                  t={t}
                />
              </div>
            </div>
          )}

          {(anyRebuilt || anyChanged) && (
            <ul className="flex flex-col gap-1 text-xs text-gray-600" data-testid="trends-notes">
              {anyRebuilt && <li>* {t("rebuiltNote")}</li>}
              {anyChanged && <li data-testid="trends-changed-note">{t("changedNote")}</li>}
            </ul>
          )}

          {empty ? (
            <Panel>
              <p className="text-center text-sm text-gray-600">{t("noRows")}</p>
            </Panel>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title={t("collectionChart")} lead={t("collectionNote")}>
                <MonthChart
                  {...chart}
                  {...money}
                  testId="chart-collection"
                  series={[
                    { key: "due", label: t("due"), className: "bg-gray-300" },
                    { key: "collected", label: t("collected"), className: "bg-brand-600" },
                  ]}
                  values={months.map((m) => [m.totals.rentDue, m.totals.rentCollected])}
                />
              </Panel>
              <Panel title={t("occupancyChart")} lead={t("occupancyNote")}>
                <MonthChart
                  {...chart}
                  {...pct}
                  testId="chart-occupancy"
                  series={[{ key: "occupancy", label: t("occupancy"), className: "bg-brand-600" }]}
                  values={months.map((m) => [m.totals.occupancy ?? 0])}
                />
              </Panel>
              <Panel title={t("arrearsChart")} lead={t("arrearsNote")}>
                <MonthChart
                  {...chart}
                  {...money}
                  stacked
                  testId="chart-arrears"
                  series={[
                    { key: "upTo90", label: t("upTo90"), className: "bg-[#e3c48e]" },
                    { key: "upTo365", label: t("upTo365"), className: "bg-[#945d14]" },
                    { key: "over365", label: t("over365"), className: "bg-[#9e2f2b]" },
                  ]}
                  values={months.map((m) => [
                    m.totals.arrearsUpTo90,
                    m.totals.arrearsUpTo365,
                    m.totals.arrearsOver365,
                  ])}
                />
              </Panel>
              <Panel title={t("riskChart")} lead={t("riskNote")}>
                <MonthChart
                  {...chart}
                  {...money}
                  stacked
                  testId="chart-risk"
                  series={[
                    { key: "arrears", label: t("arrears"), className: "bg-[#9e2f2b]" },
                    { key: "whiteLand", label: t("whiteLand"), className: "bg-land" },
                    { key: "vacant", label: t("vacant"), className: "bg-gray-400" },
                  ]}
                  values={months.map((m) => [
                    m.totals.arrears,
                    m.totals.whiteLandFee,
                    m.totals.vacantFee,
                  ])}
                />
              </Panel>
              <Panel title={t("moneyChart")} lead={t("moneyNote")}>
                <MonthChart
                  {...chart}
                  {...money}
                  testId="chart-money"
                  series={[
                    { key: "income", label: t("income"), className: "bg-brand-600" },
                    { key: "expenses", label: t("expenses"), className: "bg-gray-400" },
                  ]}
                  values={months.map((m) => [m.totals.incomeInMonth, m.totals.expensesInMonth])}
                />
              </Panel>
              <Panel title={t("yieldChart")} lead={t("yieldNote")}>
                <MonthChart
                  {...chart}
                  axis={t("axisPercent")}
                  format={(v) => percent(v, 2)}
                  testId="chart-yield"
                  series={[{ key: "yield", label: t("yield"), className: "bg-brand-600" }]}
                  values={months.map((m) => [m.totals.yieldOnValue ?? 0])}
                />
              </Panel>
            </div>
          )}

          <Panel title={t("byMonth")} flush testId="trends-table">
            <table className="data-table data-table-compact [&_td]:whitespace-nowrap [&_th]:!whitespace-normal [&_th]:align-bottom">
              <thead>
                <tr>
                  <th>{t("month")}</th>
                  <th>{t("properties")}</th>
                  <th>{t("inSar", { label: t("due") })}</th>
                  <th>{t("inSar", { label: t("collected") })}</th>
                  <th>{t("collectionRate")}</th>
                  <th>{t("occupancy")}</th>
                  <th>{t("inSar", { label: t("arrears") })}</th>
                  <th>{t("inSar", { label: t("valueAtRisk") })}</th>
                  <th>{t("inSar", { label: t("net") })}</th>
                  <th>{t("yield")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {[...months].reverse().map((m) => (
                  <tr
                    key={m.month}
                    data-testid="trend-row"
                    data-month={monthPath(m.month)}
                    data-due={m.totals.rentDue}
                    data-collected={m.totals.rentCollected}
                    data-changed={m.changed}
                  >
                    <td>
                      <Link href={`/trends/${monthPath(m.month)}${query}`} className="link">
                        {monthLong(m.month, locale)}
                      </Link>
                    </td>
                    <td>{m.totals.properties}</td>
                    <td>{formatAmount(m.totals.rentDue)}</td>
                    <td>{formatAmount(m.totals.rentCollected)}</td>
                    <td dir="ltr">{percent(m.totals.collectionRate)}</td>
                    <td dir="ltr">{percent(m.totals.occupancy)}</td>
                    <td>{formatAmount(m.totals.arrears)}</td>
                    <td>{formatAmount(m.totals.valueAtRisk)}</td>
                    <td className={m.totals.netInMonth < 0 ? "text-red-700" : ""}>
                      {formatAmount(m.totals.netInMonth)}
                    </td>
                    <td dir="ltr">{percent(m.totals.yieldOnValue, 2)}</td>
                    <td className="flex gap-1">
                      {m.rebuilt && <Badge>{t("rebuilt")}</Badge>}
                      {m.changed > 0 && (
                        <Badge tone="warning" testId="trend-changed">
                          {t("changed", { count: m.changed })}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </>
      )}
    </section>
  );
}

/** "+1,200.00 ريال" with the sign written out. */
function signed(halalas: number, sar: (h: number) => string) {
  return `${halalas > 0 ? "+" : halalas < 0 ? "-" : "±"}${sar(Math.abs(halalas))}`;
}

/** One headline figure for the latest month, with the change on the month before. */
function Kpi(props: {
  testId: string;
  label: string;
  value: string;
  change: string | null;
  points?: boolean;
  t: (key: string, values?: Record<string, string>) => string;
}) {
  const change =
    props.change === null
      ? props.t("noPrevious")
      : props.t("vsPrevious", {
          change: props.points ? props.t("points", { value: props.change }) : props.change,
        });
  return (
    <div className="card p-5" data-testid={props.testId}>
      <p className="stat-label">{props.label}</p>
      <p className="mt-1.5 text-[1.75rem] leading-tight font-semibold text-gray-900 tabular-nums">
        <bdi>{props.value}</bdi>
      </p>
      <p className="mt-1 text-xs text-gray-500" data-testid={`${props.testId}-change`}>
        <bdi>{change}</bdi>
      </p>
    </div>
  );
}
