import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { StatusBadge } from "@/components/classification/status-badge";
import { pageAccess } from "@/lib/authz/guard";
import { ownerDashboard } from "@/lib/dashboard/owner";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";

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
  const { allowed, db } = await pageAccess("dashboard:read", "dashboard");
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations("dashboard");
  const tc = await getTranslations("classification");
  const locale = await getLocale();
  const today = todayInRiyadh();
  const d = await ownerDashboard(db, today);
  const sar = (halalas: number) => formatSar(halalas, locale);

  const parts = [
    { key: "losses", testId: "losses", value: d.arrearsHalalas, color: "bg-brand" },
    {
      key: "whiteLandFees",
      testId: "white-land-fees",
      value: d.whiteLandFeeHalalas,
      color: "bg-gray-400",
    },
    { key: "vacantFees", testId: "vacant-fees", value: d.vacantFeeHalalas, color: "bg-gray-300" },
  ] as const;
  const letShare = d.units === 0 ? 0 : (d.letUnits / d.units) * 100;
  const topRisk = d.topActions[0]?.valueAtRiskHalalas ?? 0;
  const manyOwners = new Set(d.topActions.map((a) => a.ownerName)).size > 1;

  return (
    <section data-testid="page-dashboard" className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="page-title">{t("title")}</h1>
        <p className="text-sm text-gray-500">{t("asOf", { date: isolateDate(today) })}</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5 lg:col-span-2">
          <p className="text-sm text-gray-600">{t("atRisk")}</p>
          <p
            className="mt-1 text-4xl font-semibold text-gray-900 tabular-nums"
            data-testid="at-risk"
          >
            <span dir="ltr">{sar(d.atRiskHalalas)}</span>
          </p>
          {d.atRiskHalalas > 0 && (
            <div
              className="mt-4 flex h-3 overflow-hidden rounded-sm bg-gray-100"
              role="img"
              aria-label={t("splitLabel")}
            >
              {parts
                .filter((p) => p.value > 0)
                .map((p) => (
                  <div
                    key={p.key}
                    className={p.color}
                    style={{ width: `${(p.value / d.atRiskHalalas) * 100}%` }}
                  />
                ))}
            </div>
          )}
          <dl className="mt-3 grid grid-cols-3 gap-4">
            {parts.map((p) => (
              <div key={p.key}>
                <dt className="flex items-center gap-1.5 text-xs text-gray-600">
                  <span className={`inline-block size-2.5 rounded-sm ${p.color}`} />
                  {t(p.key)}
                </dt>
                <dd
                  className={`mt-0.5 text-base tabular-nums ${p.key === "losses" ? "font-semibold text-brand" : "text-gray-800"}`}
                  data-testid={p.testId}
                >
                  <span dir="ltr">{sar(p.value)}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="card flex flex-col p-5">
          <dl className="flex flex-col gap-2.5 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-gray-600">{t("totalAssets")}</dt>
              <dd className="text-lg font-semibold text-gray-900 tabular-nums">
                <span data-testid="approved-count">{d.assetCount}</span>
              </dd>
            </div>
            <p className="-mt-2 text-xs text-gray-500">{t("byType", d.byType)}</p>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-gray-600">{t("marketValue")}</dt>
              <dd className="font-semibold text-gray-900 tabular-nums">
                <span dir="ltr" data-testid="market-value">
                  {sar(d.valueHalalas)}
                </span>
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
                <div className="h-full bg-gray-500" style={{ width: `${letShare}%` }} />
              </div>
            </div>
          </dl>
          {d.awaitingApproval > 0 && (
            <Link href="/review" className="link mt-auto pt-3 text-sm" data-testid="pending-count">
              {t("pending", { count: d.awaitingApproval })}
            </Link>
          )}
        </div>
      </div>

      <section className="card overflow-hidden">
        <div className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="card-title">{t("topActions")}</h2>
          <Link href="/classification" className="link text-sm">
            {tc("seeAll")}
          </Link>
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
                  <th className="w-8">{tc("rank")}</th>
                  <th>{tc("asset")}</th>
                  {manyOwners && <th>{tc("owner")}</th>}
                  <th>{tc("status")}</th>
                  <th>{tc("action")}</th>
                  <th className="w-64">{tc("valueAtRisk")}</th>
                </tr>
              </thead>
              <tbody>
                {d.topActions.map((a, i) => (
                  <tr key={a.assetId} data-testid="top-action" data-code={a.code}>
                    <td className="text-gray-500">{i + 1}</td>
                    <td>
                      <Link href={`/assets/${a.assetId}`} className="link" dir="ltr">
                        {a.code}
                      </Link>
                    </td>
                    {manyOwners && <td>{a.ownerName}</td>}
                    <td>
                      <StatusBadge status={a.status} />
                    </td>
                    <td>{a.proposedAction ?? tc("unclassified")}</td>
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="h-2 flex-1" aria-hidden>
                          <div
                            className="h-full rounded-sm bg-brand/70"
                            style={{ width: `${(a.valueAtRiskHalalas / topRisk) * 100}%` }}
                          />
                        </div>
                        <span dir="ltr" className="w-32 text-end tabular-nums">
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

      <p className="text-xs text-gray-500">{t("footnote")}</p>
    </section>
  );
}
