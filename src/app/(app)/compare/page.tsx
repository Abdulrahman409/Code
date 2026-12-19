import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ExportButtons } from "@/components/export/export-buttons";
import { Money } from "@/components/money";
import { MonthsByShareNote, ShareTag } from "@/components/shares/by-share-note";
import { monthLong, percent } from "@/components/trends/format";
import { PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { compareReport } from "@/lib/compare/queries";
import { FIGURES, worseThanMedian, type FigureKey, type Figures } from "@/lib/compare/report";
import { isolateDate } from "@/lib/leases/format";
import { monthEnd } from "@/lib/snapshots/months";
import { shareLens, trendViewer } from "@/lib/shares/lens";

/**
 * Comparing properties and decline alerts (after-pilot item 6, decided
 * 19 December 2026): the latest frozen month, each property against the
 * median of its type, and the properties that fell from their three-month
 * average. The manager and finance see the whole company; an owner sees
 * their own properties, by share.
 */
export default async function ComparePage() {
  const { allowed, db, user } = await pageAccess("trends:read", "compare");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("compare");
  const ta = await getTranslations("assets");
  const locale = await getLocale();
  const report = await compareReport(db, trendViewer(user, await shareLens(user)));

  const isMoney = (k: FigureKey) => k === "arrears" || k === "netIncome12";
  const show = (k: FigureKey, v: number | null) =>
    v === null ? "—" : isMoney(k) ? <Money halalas={v} locale={locale} /> : percent(v);
  const change = (k: FigureKey, latest: number, average: number) => {
    if (isMoney(k)) {
      const d = Math.round(latest - average);
      return (
        <span dir="ltr">
          {d > 0 ? "+" : d < 0 ? "-" : ""}
          <Money halalas={Math.abs(d)} locale={locale} />
        </span>
      );
    }
    const d = latest - average;
    const text = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(Math.abs(d));
    return t("points", { value: `${d > 0 ? "+" : d < 0 ? "-" : ""}${text}` });
  };

  return (
    <section data-testid="page-compare" className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        lead={t("lead")}
        actions={report && can(user.role, "reports:export") && <ExportButtons excel="compare" />}
      />
      {!report ? (
        <Panel>
          <p className="text-center text-sm text-gray-600" data-testid="compare-empty">
            {t("empty")}
          </p>
        </Panel>
      ) : (
        <>
          <p className="text-sm text-gray-600" data-testid="compare-month">
            {t("month", { month: monthLong(report.month, locale) })}
          </p>
          <MonthsByShareNote show={report.byShare} />

          <Panel
            title={t("alertsTitle")}
            lead={t("alertsLead", { date: isolateDate(monthEnd(report.month)) })}
            testId="compare-alerts"
            flush
          >
            {report.thresholds.length === 0 ? (
              <p className="p-5 text-sm text-amber-800" data-testid="compare-no-thresholds">
                {t("noThresholds")}
              </p>
            ) : report.alerts.length === 0 ? (
              <p className="p-5 text-sm text-gray-600" data-testid="compare-no-alerts">
                {t("noAlerts")}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t("property")}</th>
                      <th>{t("type")}</th>
                      <th>{t("figure")}</th>
                      <th>{t("latest")}</th>
                      <th>{t("average")}</th>
                      <th>{t("change")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.alerts.map((a) => (
                      <tr
                        key={`${a.assetId}-${a.figure}`}
                        data-testid="compare-alert"
                        data-code={a.code}
                        data-figure={a.figure}
                        data-latest={Math.round(a.latest * 100) / 100}
                        data-average={Math.round(a.average * 100) / 100}
                      >
                        <td>
                          <Link href={`/assets/${a.assetId}`} className="link code">
                            {a.code}
                          </Link>
                          <ShareTag share={a.share} />
                        </td>
                        <td>{ta(`types.${a.assetType}`)}</td>
                        <td>{t(`figures.${a.figure}`)}</td>
                        <td>{show(a.figure, a.latest)}</td>
                        <td>{show(a.figure, a.average)}</td>
                        <td className="text-amber-800">{change(a.figure, a.latest, a.average)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {report.groups.length === 0 ? (
            <Panel>
              <p className="text-center text-sm text-gray-600" data-testid="compare-none">
                {t("noProperties")}
              </p>
            </Panel>
          ) : (
            report.groups.map((g) => (
              <Panel
                key={g.type}
                title={ta(`types.${g.type}`)}
                lead={t("groupLead", { count: g.properties.length })}
                testId="compare-group"
                flush
              >
                <div className="overflow-x-auto" data-type={g.type}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("property")}</th>
                        <th>{t("owner")}</th>
                        {FIGURES.map((k) => (
                          <th key={k}>{t(`figures.${k}`)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr data-testid="compare-median" className="bg-gray-50 font-medium">
                        <td colSpan={2}>{t("median")}</td>
                        {FIGURES.map((k) => (
                          <td key={k} data-figure={k}>
                            {show(k, g.median[k])}
                          </td>
                        ))}
                      </tr>
                      {g.properties.map((p) => (
                        <tr key={p.assetId} data-testid="compare-row" data-code={p.code}>
                          <td>
                            <Link href={`/assets/${p.assetId}`} className="link code">
                              {p.code}
                            </Link>
                            <ShareTag share={p.share} />
                          </td>
                          <td dir="auto">{p.ownerName}</td>
                          {FIGURES.map((k) => (
                            <FigureCell
                              key={k}
                              k={k}
                              figures={p.figures}
                              median={g.median}
                              shown={show(k, p.figures[k])}
                              worse={t("worse")}
                            />
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            ))
          )}
          <p className="text-xs text-gray-600">{t("rule")}</p>
        </>
      )}
    </section>
  );
}

function FigureCell(props: {
  k: FigureKey;
  figures: Figures;
  median: Figures;
  shown: React.ReactNode;
  worse: string;
}) {
  const v = props.figures[props.k];
  const bad = worseThanMedian(props.k, v, props.median[props.k]);
  return (
    <td
      data-figure={props.k}
      data-value={v === null ? "" : Math.round(v * 100) / 100}
      data-worse={bad ? "true" : "false"}
      title={bad ? props.worse : undefined}
      className={bad ? "font-medium text-amber-800" : undefined}
    >
      {props.shown}
    </td>
  );
}
