import { PeekLink } from "@/components/peek/peek-link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ExportButtons } from "@/components/export/export-buttons";
import { ReportLetterhead } from "@/components/export/report-letterhead";
import { cityName } from "@/lib/cities/list";
import { PageHeader, Panel, Stat } from "@/components/ui";
import { ByShareNote, ShareTag } from "@/components/shares/by-share-note";
import { shareLens } from "@/lib/shares/lens";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatAmount, formatSar, isolateDate } from "@/lib/leases/format";
import { netIncomeReport } from "@/lib/net-income/queries";
import { CityFilter, cityParam } from "@/components/city-filter";
import { Money } from "@/components/money";

/**
 * Net income and net yield over the last 12 months (after-pilot item 2).
 * Rules: src/lib/net-income/calc.ts. Owners see their own assets, the
 * portfolio manager and finance the whole company.
 */
export default async function NetIncomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { allowed, db, user } = await pageAccess("reports:read", "net-income");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("netIncome");
  const ta = await getTranslations("assets");
  const tl = await getTranslations("letterhead");
  const locale = await getLocale();
  const city = cityParam(await searchParams);
  const lens = await shareLens(user);
  const report = await netIncomeReport(db, todayInRiyadh(), city, lens);
  const { totals } = report;

  const sar = (halalas: number | null) =>
    halalas === null ? "—" : <Money halalas={halalas} locale={locale} />;
  // In the table the currency is named once, in the column header.
  const amt = (halalas: number | null) => (halalas === null ? "—" : formatAmount(halalas));
  const inSar = (label: string) => t("inSar", { label });
  const pct = (v: number | null) =>
    v === null
      ? "—"
      : `${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)}%`;
  const tone = (n: number) => (n < 0 ? "text-red-700" : "");

  return (
    <section data-testid="page-net-income" className="flex flex-col gap-6">
      <ReportLetterhead
        db={db}
        userName={user.name}
        report="net-income"
        title={t("title")}
        period={tl(city ? "rangeIn" : "range", {
          from: isolateDate(report.from),
          to: isolateDate(report.today),
          city: city ? cityName(city, locale) : "",
        })}
        figures={[
          { label: tl("netIncome.collected"), value: sar(totals.collectedHalalas) },
          { label: tl("netIncome.expenses"), value: sar(totals.expensesHalalas) },
          { label: tl("netIncome.net"), value: sar(totals.netHalalas) },
          { label: tl("netIncome.yield"), value: <bdi dir="ltr">{pct(totals.yieldOnValue)}</bdi> },
        ]}
      />
      <PageHeader
        title={t("title")}
        lead={t("lead", { from: isolateDate(report.from), to: isolateDate(report.today) })}
        actions={can(user.role, "reports:export") && <ExportButtons excel="net-income" />}
      />
      <ByShareNote lens={lens} />

      <CityFilter action="/net-income" cities={report.cities} city={city} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={t("collected")}
          value={sar(totals.collectedHalalas)}
          testId="ni-collected"
          note={
            report.hasShortTerm && (
              <span data-testid="ni-short-term-note">
                {t("shortTermNote", { amount: amt(totals.shortTermHalalas) })}
              </span>
            )
          }
        />
        <Stat label={t("expenses")} value={sar(totals.expensesHalalas)} testId="ni-expenses" />
        <Stat
          label={t("net")}
          value={<span className={tone(totals.netHalalas)}>{sar(totals.netHalalas)}</span>}
          testId="ni-net"
        />
        <Stat
          label={t("yields")}
          value={
            <span className="flex flex-col gap-1 text-lg" data-testid="ni-yields">
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-normal text-gray-500">{t("onValue")}</span>
                <span dir="ltr" data-testid="ni-yield-value">
                  {pct(totals.yieldOnValue)}
                </span>
              </span>
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-normal text-gray-500">{t("onCost")}</span>
                <span dir="ltr" data-testid="ni-yield-cost">
                  {pct(totals.yieldOnCost)}
                </span>
              </span>
            </span>
          }
          note={t("yieldsNote")}
        />
      </div>

      <Panel
        title={t("byAsset")}
        lead={
          <>
            {t("rule")}
            {totals.missingValue > 0 && <> · {t("missingValue", { count: totals.missingValue })}</>}
            {totals.missingCost > 0 && <> · {t("missingCost", { count: totals.missingCost })}</>}
            {report.awaitingApproval > 0 && (
              <> · {t("awaiting", { count: report.awaitingApproval })}</>
            )}
          </>
        }
        flush
      >
        {report.rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-gray-600">{t("empty")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table data-table-compact [&_td]:whitespace-nowrap [&_th]:!whitespace-normal [&_th]:align-bottom">
              <thead>
                <tr>
                  <th>{t("code")}</th>
                  <th>{t("type")}</th>
                  <th>{t("owner")}</th>
                  <th>{inSar(t("collected"))}</th>
                  {report.hasShortTerm && <th>{inSar(t("shortTerm"))}</th>}
                  <th>{inSar(t("expenses"))}</th>
                  <th>{inSar(t("net"))}</th>
                  <th>{inSar(t("value"))}</th>
                  <th>{t("yieldOnValue")}</th>
                  <th>{inSar(t("purchasePrice"))}</th>
                  <th>{t("yieldOnCost")}</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.assetId} data-testid="ni-row" data-code={r.code}>
                    <td>
                      <PeekLink
                        kind="asset"
                        id={r.assetId}
                        href={`/assets/${r.assetId}`}
                        className="link"
                        dir="ltr"
                      >
                        <span className="code">{r.code}</span>
                      </PeekLink>
                      <ShareTag share={r.share} />
                    </td>
                    <td>{ta(`types.${r.type}`)}</td>
                    <td className="min-w-32 !whitespace-normal">{r.ownerName}</td>
                    <td data-testid="ni-row-collected">{amt(r.collectedHalalas)}</td>
                    {report.hasShortTerm && (
                      <td data-testid="ni-row-short-term">{amt(r.shortTermHalalas)}</td>
                    )}
                    <td data-testid="ni-row-expenses">{amt(r.expensesHalalas)}</td>
                    <td data-testid="ni-row-net" className={tone(r.netHalalas)}>
                      {amt(r.netHalalas)}
                    </td>
                    <td>{amt(r.valueHalalas)}</td>
                    <td dir="ltr" data-testid="ni-row-yield-value">
                      {pct(r.yieldOnValue)}
                    </td>
                    <td>{amt(r.purchaseHalalas)}</td>
                    <td dir="ltr" data-testid="ni-row-yield-cost">
                      {pct(r.yieldOnCost)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={3}>{t("total")}</td>
                  <td>{amt(totals.collectedHalalas)}</td>
                  {report.hasShortTerm && <td>{amt(totals.shortTermHalalas)}</td>}
                  <td>{amt(totals.expensesHalalas)}</td>
                  <td className={tone(totals.netHalalas)}>{amt(totals.netHalalas)}</td>
                  <td>
                    {amt(totals.missingValue === report.rows.length ? null : totals.valueHalalas)}
                  </td>
                  <td dir="ltr">{pct(totals.yieldOnValue)}</td>
                  <td>
                    {amt(totals.missingCost === report.rows.length ? null : totals.purchaseHalalas)}
                  </td>
                  <td dir="ltr">{pct(totals.yieldOnCost)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Panel>
    </section>
  );
}
