import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { monthLong, monthPath } from "@/components/trends/format";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { MonthsByShareNote, ShareTag } from "@/components/shares/by-share-note";
import { shareLens, trendViewer } from "@/lib/shares/lens";
import { formatAmount, isolateDate } from "@/lib/leases/format";
import type { AssetMonthFigures } from "@/lib/snapshots/service";
import { filterQuery, parseMonth, readFilters, trendPropertyReport } from "@/lib/snapshots/queries";

type Money = Exclude<
  keyof AssetMonthFigures,
  | "assetId"
  | "assetType"
  | "city"
  | "district"
  | "ownerId"
  | "agentId"
  | "unitCount"
  | "letUnitCount"
>;

/** The figures shown side by side, frozen and from today's records. */
const LINES: { key: Money; label: string }[] = [
  { key: "rentDue", label: "due" },
  { key: "rentCollected", label: "collected" },
  { key: "arrearsUpTo90", label: "upTo90" },
  { key: "arrearsUpTo365", label: "upTo365" },
  { key: "arrearsOver365", label: "over365" },
  { key: "whiteLandFee", label: "whiteLand" },
  { key: "vacantFee", label: "vacant" },
  { key: "incomeInMonth", label: "income" },
  { key: "expensesInMonth", label: "expenses" },
  { key: "netIncome12", label: "netIncome12" },
  { key: "marketValue", label: "marketValue" },
];

/**
 * One property in one frozen month (after-pilot item 10): the frozen
 * figures, the same month from today's records when they differ, and the
 * rent payments due or collected in the month as they stand today.
 */
export default async function TrendPropertyPage(props: PageProps<"/trends/[month]/[assetId]">) {
  const { month: param, assetId } = await props.params;
  const { allowed, db, user } = await pageAccess("trends:read", "trends");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("trends");
  const ta = await getTranslations("assets");
  const locale = await getLocale();
  const month = parseMonth(param);
  const viewer = trendViewer(user, await shareLens(user));
  const report = month ? await trendPropertyReport(db, month, assetId, viewer) : null;
  if (!month || !report) {
    await logPageDenied(user, "trends-property");
    return <AccessDenied />;
  }
  const query = filterQuery(readFilters(await props.searchParams));
  const { frozen, now } = report;
  const amount = (h: number | null) => (h === null ? "—" : formatAmount(h));

  return (
    <section data-testid="page-trends-property" className="flex flex-col gap-6">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            <bdi dir="ltr">{report.asset.code}</bdi>
            <ShareTag share={report.frozen.share} />
            <span className="text-gray-500">·</span>
            {monthLong(month, locale)}
            {report.rebuilt && <Badge>{t("rebuilt")}</Badge>}
            {report.changed && (
              <Badge tone="warning" testId="property-changed">
                {t("changedBadge")}
              </Badge>
            )}
          </span>
        }
        lead={`${ta(`types.${report.asset.type}`)} · ${t("propertyLead")}`}
        actions={
          <Link href={`/trends/${monthPath(month)}${query}`} className="btn btn-secondary">
            {t("back")}
          </Link>
        }
      />
      <MonthsByShareNote show={report.frozen.share !== null} />

      <Panel
        title={t("frozen")}
        lead={!now ? t("goneProperty") : report.changed ? t("changedProperty") : t("sameProperty")}
        flush
        testId="property-figures"
      >
        <table className="data-table data-table-compact">
          <thead>
            <tr>
              <th>{t("figure")}</th>
              <th>{t("inSar", { label: t("frozen") })}</th>
              {report.changed && now && <th>{t("inSar", { label: t("now") })}</th>}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{t("let")}</td>
              <td data-testid="frozen-let">
                <bdi dir="ltr">
                  {frozen.letUnitCount} / {frozen.unitCount}
                </bdi>
              </td>
              {report.changed && now && (
                <td>
                  <bdi dir="ltr">
                    {now.letUnitCount} / {now.unitCount}
                  </bdi>
                </td>
              )}
            </tr>
            {LINES.map((l) => {
              const differs =
                now !== null && l.key !== "marketValue" && frozen[l.key] !== now[l.key];
              return (
                <tr key={l.key}>
                  <td>{t(l.label)}</td>
                  <td data-testid={`frozen-${l.key}`}>{amount(frozen[l.key])}</td>
                  {report.changed && now && (
                    <td
                      data-testid={`now-${l.key}`}
                      className={differs ? "font-semibold text-amber-800" : "text-gray-500"}
                    >
                      {l.key === "marketValue" ? "" : amount(now[l.key])}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>

      <Panel title={t("payments")} lead={t("paymentsNote")} flush testId="property-payments">
        {report.payments.length === 0 ? (
          <p className="p-6 text-center text-sm text-gray-600">{t("noPayments")}</p>
        ) : (
          <table className="data-table data-table-compact">
            <thead>
              <tr>
                <th>{t("unit")}</th>
                <th>{t("dueDate")}</th>
                <th>{t("inSar", { label: t("amountDue") })}</th>
                <th>{t("inSar", { label: t("amountCollected") })}</th>
                <th>{t("collectionDate")}</th>
              </tr>
            </thead>
            <tbody>
              {report.payments.map((p) => (
                <tr key={p.id} data-testid="payment-row" data-collected={p.amountCollected}>
                  <td dir="ltr">{p.unitCode}</td>
                  <td>{isolateDate(p.dueDate)}</td>
                  <td>{formatAmount(p.amountDue)}</td>
                  <td>{formatAmount(p.amountCollected)}</td>
                  <td>{isolateDate(p.collectionDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </section>
  );
}
