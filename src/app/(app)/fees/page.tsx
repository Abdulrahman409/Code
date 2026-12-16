import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { Badge, PageHeader, Panel, Stat } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { whiteLandReport } from "@/lib/fees/queries";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { toHalalas } from "@/lib/leases/money";

/** White land fees per owner and plot (Phase 7 step 2). Rules: src/lib/fees/white-land.ts. */
export default async function FeesPage() {
  const { allowed, db } = await pageAccess("reports:read", "fees");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("whiteLand");
  const locale = await getLocale();
  const today = todayInRiyadh();
  const report = await whiteLandReport(db, today);

  const number = (v: string | null, digits = 0) =>
    v === null
      ? "—"
      : new Intl.NumberFormat(locale === "ar" ? "ar-SA-u-nu-latn" : "en-SA", {
          minimumFractionDigits: digits,
          maximumFractionDigits: 2,
        }).format(Number(v));
  const sar = (halalas: number) => formatSar(halalas, locale);
  const overCount = report.owners.filter((o) => o.overThreshold).length;

  return (
    <section data-testid="page-fees" className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        lead={
          <>
            {t("lead", { date: isolateDate(today) })}{" "}
            {report.thresholdSqm === null
              ? t("noThreshold")
              : t("threshold", { area: number(report.thresholdSqm) })}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label={t("ownersCount")} value={report.owners.length} />
        <Stat label={t("ownersOver")} value={overCount} testId="fees-owners-over" />
        <Stat label={t("totalDue")} value={sar(report.totalFeeHalalas)} testId="fees-total" />
      </div>

      {report.owners.length === 0 && (
        <div className="card p-8 text-center text-sm text-gray-600">{t("empty")}</div>
      )}

      {report.owners.map((owner) => (
        <Panel
          key={owner.ownerId}
          testId={`fees-owner-${owner.ownerId}`}
          title={owner.ownerName}
          lead={
            <>
              {t("countedArea", { area: number(owner.countedAreaSqm, 2) })}
              {owner.awaitingApproval > 0 && (
                <> · {t("awaitingNote", { count: owner.awaitingApproval })}</>
              )}
              {owner.plotsWithoutArea > 0 && (
                <> · {t("noAreaNote", { count: owner.plotsWithoutArea })}</>
              )}
            </>
          }
          actions={
            <Badge tone={owner.overThreshold ? "warning" : "neutral"} testId="fees-threshold">
              {owner.overThreshold ? t("over") : t("notOver")}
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
                      <Link href={`/assets/${plot.assetId}`} className="link" dir="ltr">
                        {plot.code}
                      </Link>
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
    </section>
  );
}
