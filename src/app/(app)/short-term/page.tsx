import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ExportButtons } from "@/components/export/export-buttons";
import { ReportLetterhead } from "@/components/export/report-letterhead";
import { Money } from "@/components/money";
import { ByShareNote, ShareTag } from "@/components/shares/by-share-note";
import { monthLong, percent } from "@/components/trends/format";
import { PageHeader, Panel, Stat } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatAmount } from "@/lib/leases/format";
import { shareLens } from "@/lib/shares/lens";
import { monthOf, type MonthFigures } from "@/lib/shortterm/calc";
import { monthParam, shortTermReport } from "@/lib/shortterm/report";

/**
 * Short-term rentals (after-pilot item 11 step 3): every unit let by the
 * night, for one month, with the platform split and the last twelve months.
 * Owners see their own units (money by share), the manager and finance the
 * company. Rules: src/lib/shortterm/calc.ts.
 */
export default async function ShortTermPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { allowed, db, user } = await pageAccess("shortterm:read", "shortTerm");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("shortTerm.report");
  const tl = await getTranslations("letterhead");
  const locale = await getLocale();
  const today = todayInRiyadh();
  const month = monthParam((await searchParams).month, today) ?? monthOf(today);
  const lens = await shareLens(user);
  const r = await shortTermReport(db, month, today, lens);
  const f = r.total;

  const sar = (halalas: number | null) =>
    halalas === null ? "—" : <Money halalas={halalas} locale={locale} />;
  const amt = (halalas: number | null) => (halalas === null ? "—" : formatAmount(halalas));
  const pct = (v: number | null) => (v === null ? "—" : percent(v * 100));
  const inSar = (label: string) => t("inSar", { label });
  const tone = (n: number) => (n < 0 ? "text-red-700" : "");
  const query = month === monthOf(today) ? undefined : `month=${month}`;

  const figureHeads = (
    <>
      <th scope="col" className="num">
        {t("available")}
      </th>
      <th scope="col" className="num">
        {t("booked")}
      </th>
      <th scope="col" className="num">
        {t("occupancy")}
      </th>
      <th scope="col" className="num">
        {inSar(t("averageRate"))}
      </th>
      <th scope="col" className="num">
        {inSar(t("revenuePerNight"))}
      </th>
      <th scope="col" className="num">
        {inSar(t("gross"))}
      </th>
      <th scope="col" className="num">
        {inSar(t("commission"))}
      </th>
      <th scope="col" className="num">
        {inSar(t("expenses"))}
      </th>
      <th scope="col" className="num">
        {inSar(t("netIncome"))}
      </th>
    </>
  );
  const figureCells = (x: MonthFigures) => (
    <>
      <td className="num" data-testid="st-available">
        {x.availableNights}
      </td>
      <td className="num" data-testid="st-booked">
        {x.bookedNights}
      </td>
      <td className="num" data-testid="st-occupancy">
        <bdi dir="ltr">{pct(x.occupancy)}</bdi>
      </td>
      <td className="num" data-testid="st-adr" data-value={x.averageRate ?? ""}>
        {amt(x.averageRate)}
      </td>
      <td className="num" data-testid="st-revpar" data-value={x.revenuePerNight ?? ""}>
        {amt(x.revenuePerNight)}
      </td>
      <td className="num" data-testid="st-gross" data-value={x.gross}>
        {amt(x.gross)}
      </td>
      <td className="num" data-testid="st-commission" data-value={x.commission}>
        {amt(x.commission)}
      </td>
      <td className="num" data-testid="st-expenses" data-value={x.expenses}>
        {amt(x.expenses)}
      </td>
      <td className={`num ${tone(x.netIncome)}`} data-testid="st-net" data-value={x.netIncome}>
        {amt(x.netIncome)}
      </td>
    </>
  );

  return (
    <section data-testid="page-shortTerm" className="flex flex-col gap-6">
      <ReportLetterhead
        db={db}
        userName={user.name}
        report="short-term"
        title={t("title")}
        period={monthLong(month, locale)}
        figures={[
          { label: t("occupancy"), value: <bdi dir="ltr">{pct(f.occupancy)}</bdi> },
          { label: t("gross"), value: sar(f.gross) },
          { label: t("netAfterCommission"), value: sar(f.netAfterCommission) },
          { label: t("netIncome"), value: sar(f.netIncome) },
        ]}
      />
      <PageHeader
        title={t("title")}
        lead={t("lead")}
        actions={
          r.hasUnits &&
          can(user.role, "reports:export") && <ExportButtons excel="short-term" query={query} />
        }
      />
      <ByShareNote lens={lens} />

      {!r.hasUnits ? (
        <Panel>
          <p className="text-center text-sm text-gray-600" data-testid="st-none">
            {t("none")}
          </p>
        </Panel>
      ) : (
        <>
          <form
            method="get"
            action="/short-term"
            className="card flex flex-wrap items-end gap-3 p-4 print:hidden"
            data-testid="st-month-form"
          >
            <label className="flex min-w-48 flex-col gap-1 text-xs font-medium text-gray-600">
              {t("month")}
              <select
                name="month"
                defaultValue={month}
                data-testid="st-month"
                className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              >
                {r.months.map((m) => (
                  <option key={m} value={m}>
                    {monthLong(m, locale)}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn btn-primary" data-testid="st-month-apply">
              {t("show")}
            </button>
          </form>

          <h2 className="text-lg font-semibold" data-testid="st-month-title">
            {monthLong(month, locale)}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label={t("occupancy")}
              value={<bdi dir="ltr">{pct(f.occupancy)}</bdi>}
              note={t("nightsNote", { booked: f.bookedNights, available: f.availableNights })}
              testId="st-total-occupancy"
            />
            <Stat label={t("averageRate")} value={sar(f.averageRate)} testId="st-total-adr" />
            <Stat
              label={t("revenuePerNight")}
              value={sar(f.revenuePerNight)}
              testId="st-total-revpar"
            />
            <Stat
              label={t("netIncome")}
              value={sar(f.netIncome)}
              note={t("netNote", {
                gross: formatAmount(f.gross),
                commission: formatAmount(f.commission),
                expenses: formatAmount(f.expenses),
              })}
              testId="st-total-net"
            />
          </div>

          <Panel title={t("unitsTitle")} lead={t("unitsLead")} flush testId="st-units">
            {r.units.length === 0 ? (
              <p className="p-5 text-center text-sm text-gray-600" data-testid="st-units-empty">
                {t("noneInMonth")}
              </p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t("property")}</th>
                    <th scope="col">{t("unit")}</th>
                    {figureHeads}
                  </tr>
                </thead>
                <tbody>
                  {r.units.map((u) => (
                    <tr
                      key={u.unitId}
                      data-testid="st-unit-row"
                      data-property={u.assetCode}
                      data-unit={u.unitCode}
                    >
                      <td>
                        <Link href={`/assets/${u.assetId}`} className="link font-mono">
                          {u.assetCode}
                        </Link>
                        <ShareTag share={u.share} />
                        {u.assetName && (
                          <span className="block text-xs text-gray-600">{u.assetName}</span>
                        )}
                      </td>
                      <td>
                        <Link
                          href={`/assets/${u.assetId}/units/${u.unitId}`}
                          className="link font-mono"
                        >
                          {u.unitCode}
                        </Link>
                      </td>
                      {figureCells(u.figures)}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr data-testid="st-total-row">
                    <th scope="row" colSpan={2}>
                      {t("total")}
                    </th>
                    {figureCells(f)}
                  </tr>
                </tfoot>
              </table>
            )}
          </Panel>

          <Panel title={t("platformsTitle")} flush testId="st-platforms">
            {r.platforms.length === 0 ? (
              <p className="p-5 text-center text-sm text-gray-600">{t("noBookings")}</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">{t("platform")}</th>
                    <th scope="col" className="num">
                      {t("booked")}
                    </th>
                    <th scope="col" className="num">
                      {inSar(t("gross"))}
                    </th>
                    <th scope="col" className="num">
                      {t("shareOfRevenue")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {r.platforms.map((p) => (
                    <tr key={p.platform} data-testid="st-platform-row" data-platform={p.platform}>
                      <td>{p.platform}</td>
                      <td className="num">{p.nights}</td>
                      <td className="num" data-testid="st-platform-gross" data-value={p.gross}>
                        {amt(p.gross)}
                      </td>
                      <td className="num" data-testid="st-platform-share">
                        <bdi dir="ltr">{pct(p.share)}</bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>

          <Panel title={t("monthsTitle")} lead={t("monthsLead")} flush testId="st-months">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t("month")}</th>
                  {figureHeads}
                </tr>
              </thead>
              <tbody>
                {r.trend.map((m) => (
                  <tr key={m.month} data-testid="st-month-row" data-month={m.month}>
                    <td>
                      <Link href={`/short-term?month=${m.month}`} className="link">
                        {monthLong(m.month, locale)}
                      </Link>
                    </td>
                    {figureCells(m.figures)}
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>

          <p className="text-xs text-gray-600" data-testid="st-links">
            {t("linksNote")}{" "}
            <Link href="/net-income" className="link">
              {tl("netIncome.net")}
            </Link>
            {" · "}
            <Link href="/trends" className="link">
              {t("trendsLink")}
            </Link>
          </p>
        </>
      )}
    </section>
  );
}
