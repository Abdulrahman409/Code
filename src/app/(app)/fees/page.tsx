import { PeekLink } from "@/components/peek/peek-link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { Badge, PageHeader, Panel, Stat } from "@/components/ui";
import { ExportButtons } from "@/components/export/export-buttons";
import { ReportLetterhead } from "@/components/export/report-letterhead";
import { ByShareNote, ShareTag } from "@/components/shares/by-share-note";
import { shareLens } from "@/lib/shares/lens";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { DEFAULT_CITY, cityName } from "@/lib/cities/list";
import { CityFilter, cityParam } from "@/components/city-filter";
import { vacantFeeReport, whiteLandReport } from "@/lib/fees/queries";
import { VacantFeeSection } from "./vacant-section";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { toHalalas } from "@/lib/leases/money";
import { Money } from "@/components/money";

/**
 * Fees page (Phase 7): white land fees per owner and plot, then the vacant
 * property fee estimate per building. Rules: src/lib/fees/white-land.ts and
 * src/lib/fees/vacant.ts.
 */
export default async function FeesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { allowed, db, user } = await pageAccess("reports:read", "fees");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("whiteLand");
  const tv = await getTranslations("vacantFee");
  const tl = await getTranslations("letterhead");
  const locale = await getLocale();
  const today = todayInRiyadh();
  const lens = await shareLens(user);
  const [fullReport, fullVacant] = await Promise.all([
    whiteLandReport(db, today, undefined, lens),
    vacantFeeReport(db, today, undefined, lens),
  ]);
  // City filter (item 13): the totals follow the cities shown.
  const city = cityParam(await searchParams);
  const inCity = <T extends { city: string }>(rows: T[]) =>
    city ? rows.filter((r) => r.city === city) : rows;
  const owners = inCity(fullReport.owners);
  const report = {
    ...fullReport,
    owners,
    noCityRates: inCity(fullReport.noCityRates),
    coOwnedPending: inCity(fullReport.coOwnedPending),
    totalFeeHalalas: owners.reduce((sum, o) => sum + o.totalFeeHalalas, 0),
  };
  const buildings = inCity(fullVacant.buildings);
  const vacant = {
    ...fullVacant,
    buildings,
    settings: fullVacant.settingsByCity[city ?? DEFAULT_CITY] ?? fullVacant.settings,
    totalFeeHalalas: buildings.reduce((sum, b) => sum + (b.status === "due" ? b.feeHalalas : 0), 0),
  };

  const number = (v: string | null, digits = 0) =>
    v === null
      ? "—"
      : new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en-SA", {
          minimumFractionDigits: digits,
          maximumFractionDigits: 2,
        }).format(Number(v));
  const sar = (halalas: number) => <Money halalas={halalas} locale={locale} />;
  const overCount = report.owners.filter((o) => o.meetsThreshold).length;

  return (
    <section data-testid="page-fees" className="flex flex-col gap-6">
      <ReportLetterhead
        db={db}
        userName={user.name}
        report="fees"
        title={t("pageTitle")}
        period={tl(city ? "asOfIn" : "asOf", {
          date: isolateDate(today),
          city: city ? cityName(city, locale) : "",
        })}
        figures={[
          { label: tl("fees.ownersOver"), value: overCount },
          { label: tl("fees.whiteLand"), value: sar(report.totalFeeHalalas) },
          { label: tl("fees.vacant"), value: sar(vacant.totalFeeHalalas) },
          { label: tl("fees.total"), value: sar(report.totalFeeHalalas + vacant.totalFeeHalalas) },
        ]}
      />
      <PageHeader
        title={t("pageTitle")}
        lead={t("pageLead", { date: isolateDate(today) })}
        actions={can(user.role, "reports:export") && <ExportButtons excel="fees" />}
      />
      <ByShareNote lens={lens} />

      <CityFilter
        action="/fees"
        cities={[
          ...fullReport.owners.map((o) => o.city),
          ...fullReport.coOwnedPending.map((p) => p.city),
          ...fullVacant.buildings.map((b) => b.city),
        ]}
        city={city}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label={t("ownersOver")} value={overCount} testId="fees-owners-over" />
        <Stat label={t("totalDue")} value={sar(report.totalFeeHalalas)} testId="fees-total" />
        <Stat label={tv("totalDue")} value={sar(vacant.totalFeeHalalas)} testId="vacant-total" />
      </div>

      <div>
        <h2 className="text-base font-semibold text-gray-900">{t("title")}</h2>
        <p className="mt-0.5 text-sm text-gray-600">{t("thresholdPerCity")}</p>
      </div>

      {report.noCityRates.length > 0 && (
        <Panel testId="fees-no-rates" title={t("noRatesTitle")} lead={t("noRatesLead")} flush>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("code")}</th>
                  <th>{t("owner")}</th>
                  <th>{t("city")}</th>
                </tr>
              </thead>
              <tbody>
                {report.noCityRates.map((p) => (
                  <tr key={p.assetId} data-testid="fees-no-rates-plot" data-code={p.code}>
                    <td>
                      <PeekLink
                        kind="asset"
                        id={p.assetId}
                        href={`/assets/${p.assetId}`}
                        className="link"
                      >
                        <bdi dir="ltr" className="code">
                          {p.code}
                        </bdi>
                      </PeekLink>
                    </td>
                    <td>{p.ownerName}</td>
                    <td>{cityName(p.city, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {report.coOwnedPending.length > 0 && (
        <Panel testId="fees-co-owned" title={t("coOwnedTitle")} lead={t("coOwnedLead")} flush>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("code")}</th>
                  <th>{t("leadOwner")}</th>
                  <th>{t("city")}</th>
                </tr>
              </thead>
              <tbody>
                {report.coOwnedPending.map((p) => (
                  <tr key={p.assetId} data-testid="fees-co-owned-plot" data-code={p.code}>
                    <td>
                      <PeekLink
                        kind="asset"
                        id={p.assetId}
                        href={`/assets/${p.assetId}`}
                        className="link"
                      >
                        <bdi dir="ltr" className="code">
                          {p.code}
                        </bdi>
                      </PeekLink>
                      <ShareTag share={p.share} />
                    </td>
                    <td>{p.ownerName}</td>
                    <td>{cityName(p.city, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {report.owners.length === 0 && report.coOwnedPending.length === 0 && (
        <div className="card p-8 text-center text-sm text-gray-600">{t("empty")}</div>
      )}

      {report.owners.map((owner) => (
        <Panel
          key={`${owner.ownerId}-${owner.city}`}
          testId={`fees-owner-${owner.ownerId}${owner.city === DEFAULT_CITY ? "" : `-${owner.city}`}`}
          title={owner.ownerName}
          lead={
            <>
              <span data-testid="fees-owner-city">{cityName(owner.city, locale)}</span>
              {" · "}
              {owner.thresholdSqm === null
                ? t(owner.cityHasRates ? "noThresholdShort" : "noCityRatesShort")
                : t("thresholdShort", { area: number(owner.thresholdSqm) })}
              {" · "}
              {t("countedArea", { area: number(owner.countedAreaSqm, 2) })}
              {owner.awaitingApproval > 0 && (
                <> · {t("awaitingNote", { count: owner.awaitingApproval })}</>
              )}
              {owner.plotsWithoutArea > 0 && (
                <> · {t("noAreaNote", { count: owner.plotsWithoutArea })}</>
              )}
              {owner.coOwnedPending > 0 && (
                <> · {t("coOwnedNote", { count: owner.coOwnedPending })}</>
              )}
            </>
          }
          actions={
            <Badge tone={owner.meetsThreshold ? "warning" : "neutral"} testId="fees-threshold">
              {owner.meetsThreshold ? t("over") : t("notOver")}
            </Badge>
          }
          flush
        >
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("code")}</th>
                  <th>{t("zone")}</th>
                  <th>{t("area")}</th>
                  <th>{t("price")}</th>
                  <th>{t("value")}</th>
                  <th>{t("rate")}</th>
                  <th>{t("fee")}</th>
                </tr>
              </thead>
              <tbody>
                {owner.plots.map((plot) => (
                  <tr key={plot.assetId} data-testid="fees-plot" data-status={plot.status}>
                    <td>
                      <PeekLink
                        kind="asset"
                        id={plot.assetId}
                        href={`/assets/${plot.assetId}`}
                        className="link"
                        dir="ltr"
                      >
                        <span className="code">{plot.code}</span>
                      </PeekLink>
                    </td>
                    <td>{plot.input.priorityCategory ?? "—"}</td>
                    <td dir="ltr">{number(plot.input.areaSqm, 2)}</td>
                    <td dir="ltr">
                      {plot.input.pricePerSqm === null
                        ? "—"
                        : sar(toHalalas(plot.input.pricePerSqm))}
                    </td>
                    <td dir="ltr">
                      {plot.status === "due" || plot.status === "notDue"
                        ? sar(plot.valueHalalas)
                        : "—"}
                    </td>
                    <td dir="ltr">
                      {plot.status === "due" || plot.status === "notDue"
                        ? `${number(plot.ratePercent)}%`
                        : "—"}
                    </td>
                    <td data-testid="fees-plot-fee">
                      {plot.status === "due" ? (
                        <span dir="ltr">{sar(plot.feeHalalas)}</span>
                      ) : plot.status === "missingData" ? (
                        <Badge tone="danger">
                          {t("status.missingData", {
                            fields: plot.missing
                              .map((m) => t(`missing.${m}`))
                              .join(locale === "ar" ? "، " : ", "),
                          })}
                        </Badge>
                      ) : plot.status === "noRate" ? (
                        <Badge tone="danger">
                          {t("status.noRate", { zone: plot.priorityCategory })}
                        </Badge>
                      ) : plot.status === "noCityRates" ? (
                        <Badge>{t("status.noCityRates")}</Badge>
                      ) : plot.status === "coOwnedPending" ? (
                        <Badge>{t("status.coOwnedPending")}</Badge>
                      ) : plot.status === "awaitingApproval" ? (
                        <Badge tone="info">{t("status.awaitingApproval")}</Badge>
                      ) : (
                        <Badge>{t("status.notDue")}</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={6}>{t("ownerTotal")}</td>
                  <td dir="ltr" data-testid="fees-owner-total">
                    {sar(owner.totalFeeHalalas)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Panel>
      ))}
      <VacantFeeSection report={vacant} locale={locale} city={city ?? DEFAULT_CITY} />
    </section>
  );
}
