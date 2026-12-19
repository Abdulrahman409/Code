import { ShareTag } from "@/components/shares/by-share-note";
import { PeekLink } from "@/components/peek/peek-link";
import { getTranslations } from "next-intl/server";
import { Badge, Panel } from "@/components/ui";
import type { vacantFeeReport } from "@/lib/fees/queries";
import { VacantStatus } from "@/components/fees/vacant-status";
import { cityName } from "@/lib/cities/list";
import { formatSar } from "@/lib/leases/format";
import { toHalalas } from "@/lib/leases/money";
import { Money } from "@/components/money";

type Report = Awaited<ReturnType<typeof vacantFeeReport>>;

/** The vacant property fee estimate per building (Phase 7 step 3). */
export async function VacantFeeSection({
  report,
  locale,
  city,
}: {
  report: Report;
  locale: string;
  /** The city whose values the lead shows (item 13). */
  city: string;
}) {
  const t = await getTranslations("vacantFee");
  const sar = (halalas: number) => <Money halalas={halalas} locale={locale} />;
  const { settings } = report;
  const complete = settings.ratePercent !== null && settings.legalMonths !== null;

  return (
    <>
      <div className="mt-2">
        <h2 className="text-base font-semibold text-gray-900">{t("title")}</h2>
        <p className="mt-0.5 text-sm text-gray-600">
          {complete ? t("lead", { months: settings.legalMonths! }) : t("noSettings")}
        </p>
        <p className="mt-0.5 text-sm text-gray-600" data-testid="vacant-lead-city">
          {t("leadCity", { city: cityName(city, locale) })}
        </p>
        {settings.ratePercent !== null && (
          <p className="mt-2 flex items-center gap-2 text-sm text-gray-700">
            <span>{t("rate", { rate: `\u2066${Number(settings.ratePercent)}%\u2069` })}</span>
            {settings.rateIsEstimate && <Badge tone="warning">{t("estimate")}</Badge>}
          </p>
        )}
      </div>

      {report.buildings.length === 0 ? (
        <div className="card p-8 text-center text-sm text-gray-600">{t("empty")}</div>
      ) : (
        <Panel testId="vacant-fees" flush>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("building")}</th>
                  <th>{t("owner")}</th>
                  <th>{t("city")}</th>
                  <th>{t("units")}</th>
                  <th>{t("value")}</th>
                  <th>{t("fee")}</th>
                </tr>
              </thead>
              <tbody>
                {report.buildings.map((b) => (
                  <tr key={b.assetId} data-testid="vacant-building" data-status={b.status}>
                    <td>
                      <PeekLink
                        kind="asset"
                        id={b.assetId}
                        href={`/assets/${b.assetId}`}
                        className="link"
                        dir="ltr"
                      >
                        <span className="code">{b.code}</span>
                      </PeekLink>
                      <ShareTag share={b.share} />
                    </td>
                    <td>{b.ownerName}</td>
                    <td>{cityName(b.city, locale)}</td>
                    <td>{b.unitCount}</td>
                    <td dir="ltr">
                      {b.marketValue === null ? "—" : sar(toHalalas(b.marketValue))}
                    </td>
                    <td data-testid="vacant-building-fee">
                      <VacantStatus fee={b} locale={locale} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5}>{t("total")}</td>
                  <td dir="ltr">{sar(report.totalFeeHalalas)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Panel>
      )}
    </>
  );
}
