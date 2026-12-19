import { PeekLink } from "@/components/peek/peek-link";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { DocumentTypesForm } from "@/components/compliance/document-types-form";
import { DocumentState } from "@/components/compliance/state";
import { PageHeader, Panel, Stat } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { listDocumentTypes } from "@/lib/compliance/document-types";
import { complianceAlerts } from "@/lib/compliance/queries";
import { todayInRiyadh } from "@/lib/leases/dates";

/**
 * Compliance (after-pilot item 5): expired, missing and soon-to-expire
 * licences and certificates in the caller's scope, worst first. The
 * portfolio manager also keeps the list of document types here.
 */
export default async function CompliancePage() {
  const { allowed, db, user } = await pageAccess("compliance:read", "compliance");
  if (!allowed) return <AccessDenied />;
  const canSetup = can(user.role, "compliance:setup");
  const today = todayInRiyadh();
  const [{ rows, counts }, types] = await Promise.all([
    complianceAlerts(db, today),
    canSetup ? listDocumentTypes(db) : Promise.resolve([]),
  ]);
  const t = await getTranslations("compliance");
  const tSetup = await getTranslations("complianceSetup");
  const th = "p-1 text-start font-normal text-gray-600";

  return (
    <section data-testid="page-compliance" className="flex flex-col gap-6">
      <PageHeader title={t("title")} lead={t("lead")} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label={t("counts.expired")} value={counts.expired} testId="count-expired" />
        <Stat label={t("counts.missing")} value={counts.missing} testId="count-missing" />
        <Stat label={t("counts.dueSoon")} value={counts.dueSoon} testId="count-due-soon" />
      </div>

      <Panel title={t("title")} testId="compliance-alerts" flush>
        {rows.length === 0 ? (
          <p className="p-5 text-sm text-gray-600" data-testid="compliance-clear">
            {t("allClear")}
          </p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className={th}>{t("asset")}</th>
                <th className={th}>{t("unit")}</th>
                <th className={th}>{t("type")}</th>
                <th className={th}>{t("status")}</th>
                <th className={th}>{t("expiry")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const href = r.unitId
                  ? `/assets/${r.assetId}/units/${r.unitId}`
                  : `/assets/${r.assetId}`;
                return (
                  <tr
                    key={r.key}
                    data-testid="alert-row"
                    data-kind={r.kind}
                    data-asset={r.assetCode}
                    data-type={r.typeName}
                  >
                    <td className="p-1" dir="ltr">
                      <PeekLink
                        kind="asset"
                        id={r.assetId}
                        href={`/assets/${r.assetId}`}
                        className="link"
                      >
                        {r.assetCode}
                      </PeekLink>
                    </td>
                    <td className="p-1" dir="ltr">
                      {r.unitId ? (
                        <Link href={href} className="link">
                          {r.unitCode}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="p-1">
                      <Link href={href} className="link">
                        {r.typeName}
                      </Link>
                      {r.renewalAppliedAt && (
                        <span className="block text-xs text-gray-600" data-testid="alert-applied">
                          {t("applied", { date: r.renewalAppliedAt })}
                          {r.renewalNote && <span dir="auto"> · {r.renewalNote}</span>}
                        </span>
                      )}
                    </td>
                    <td className="p-1">
                      <DocumentState kind={r.kind} daysLeft={r.daysLeft} expires />
                    </td>
                    <td className="p-1 whitespace-nowrap" dir="ltr">
                      {r.expiryDate ?? "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>

      {canSetup && (
        <Panel title={tSetup("title")} testId="compliance-setup">
          <DocumentTypesForm rows={types} />
        </Panel>
      )}
    </section>
  );
}
