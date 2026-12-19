import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { CaseDaysForm } from "@/components/settings/case-days-form";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { casesList } from "@/lib/cases/queries";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { Money } from "@/components/money";

const STAGE_TONE = {
  OPEN: "warning",
  CONTACTED: "info",
  PROMISE: "info",
  NOTICE: "danger",
  CLOSED: "neutral",
} as const;

/**
 * Arrears case files (after-pilot item 3): open cases, oldest overdue first,
 * with their step and next step; then closed cases. Worked out on each visit.
 */
export default async function CasesPage() {
  const { allowed, db, user } = await pageAccess("case:read", "cases");
  if (!allowed) return <AccessDenied />;
  const today = todayInRiyadh();
  const { open, closed, threshold } = await casesList(db, today);
  const t = await getTranslations("cases");
  const tl = await getTranslations();
  const locale = await getLocale();
  const th = "p-1 text-start font-normal text-gray-600";

  return (
    <section data-testid="page-cases" className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        lead={
          threshold === null
            ? t(can(user.role, "case:threshold") ? "noThresholdManager" : "noThreshold")
            : t("lead", { days: threshold })
        }
      />

      <Panel title={t("openTitle")} lead={t("openLead")} testId="open-cases" flush>
        {open.length === 0 ? (
          <p className="p-5 text-sm text-gray-600">{t("noOpen")}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className={th}>{tl("leaseLists.asset")}</th>
                <th className={th}>{tl("leaseLists.unit")}</th>
                <th className={th}>{tl("leases.tenantName")}</th>
                <th className={th}>{t("stage")}</th>
                <th className={th}>{t("openedOn")}</th>
                <th className={th}>{t("overdue")}</th>
                <th className={th}>{t("daysLate")}</th>
                <th className={th}>{t("nextStep")}</th>
              </tr>
            </thead>
            <tbody>
              {open.map((r) => {
                const late = r.current.nextStepDue !== null && r.current.nextStepDue < today;
                return (
                  <tr
                    key={r.leaseId}
                    data-testid="case-row"
                    data-lease={r.leaseId}
                    data-saved={r.current.saved ? "1" : "0"}
                  >
                    <td className="p-1" dir="ltr">
                      <Link href={`/cases/${r.leaseId}`} className="link">
                        {r.assetCode}
                      </Link>
                    </td>
                    <td className="p-1" dir="ltr">
                      {r.unitCode}
                    </td>
                    <td className="p-1">
                      <Link href={`/cases/${r.leaseId}`} className="link">
                        {r.tenantName}
                      </Link>
                    </td>
                    <td className="p-1" data-testid="case-stage" data-stage={r.current.stage}>
                      <Badge tone={STAGE_TONE[r.current.stage]}>
                        {t(`stages.${r.current.stage}`)}
                      </Badge>
                    </td>
                    <td className="p-1 whitespace-nowrap">
                      {isolateDate(r.current.openedOn)}
                      <span className="block text-xs text-gray-600">
                        {r.current.automatic ? t("automatic") : t("byHand")}
                      </span>
                    </td>
                    <td className="p-1 font-semibold whitespace-nowrap" data-testid="case-overdue">
                      {<Money halalas={r.overdue} locale={locale} />}
                    </td>
                    <td className="p-1">{r.daysLate}</td>
                    <td className="p-1">
                      {r.current.nextStep ?? <span className="text-gray-500">—</span>}
                      {r.current.nextStepDue && (
                        <span
                          className={`block text-xs whitespace-nowrap ${late ? "font-semibold text-red-700" : "text-gray-600"}`}
                          data-testid={late ? "next-step-late" : undefined}
                        >
                          {t(late ? "dueWasOn" : "dueOn", {
                            date: isolateDate(r.current.nextStepDue),
                          })}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title={t("closedTitle")} testId="closed-cases" flush>
        {closed.length === 0 ? (
          <p className="p-5 text-sm text-gray-600">{t("noClosed")}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className={th}>{tl("leaseLists.asset")}</th>
                <th className={th}>{tl("leaseLists.unit")}</th>
                <th className={th}>{tl("leases.tenantName")}</th>
                <th className={th}>{t("openedOn")}</th>
                <th className={th}>{t("closedOn")}</th>
                <th className={th}>{t("closeReason")}</th>
              </tr>
            </thead>
            <tbody>
              {closed.map((r) => (
                <tr key={r.caseId} data-testid="closed-case-row" data-lease={r.leaseId}>
                  <td className="p-1" dir="ltr">
                    <Link href={`/cases/${r.leaseId}`} className="link">
                      {r.assetCode}
                    </Link>
                  </td>
                  <td className="p-1" dir="ltr">
                    {r.unitCode}
                  </td>
                  <td className="p-1">{r.tenantName}</td>
                  <td className="p-1 whitespace-nowrap">{isolateDate(r.openedOn)}</td>
                  <td className="p-1 whitespace-nowrap">{isolateDate(r.closedOn)}</td>
                  <td className="p-1">{r.reason ? t(`reasons.${r.reason}`) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {can(user.role, "case:threshold") && <CaseDaysForm days={threshold} />}
    </section>
  );
}
