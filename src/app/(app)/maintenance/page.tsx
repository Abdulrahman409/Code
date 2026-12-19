import { PeekLink } from "@/components/peek/peek-link";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { NewRequestForm } from "@/components/maintenance/request-forms";
import {
  ApprovalLimitForm,
  JobTypesForm,
  TenantTilesForm,
} from "@/components/settings/maintenance-setup";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { formatSar } from "@/lib/leases/format";
import { toHalalas } from "@/lib/leases/money";
import { riyadhDateTime, STATUS_TONE } from "@/lib/maintenance/format";
import { listJobTypes } from "@/lib/maintenance/job-types";
import { tileMapping } from "@/lib/maintenance/tile-settings";
import { maintenanceList, requestTargets, type RequestRow } from "@/lib/maintenance/queries";
import { approvalLimit } from "@/lib/settings/service";
import { Money } from "@/components/money";

/**
 * Maintenance (after-pilot item 1): open requests, late ones first, then the
 * latest finished or cancelled. Agents see their assigned properties, owners
 * their own; reviewers do not see maintenance.
 */
export default async function MaintenancePage() {
  const { allowed, db, user } = await pageAccess("maintenance:read", "maintenance");
  if (!allowed) return <AccessDenied />;
  const canWork = can(user.role, "maintenance:work");
  const canSetup = can(user.role, "maintenance:setup");
  const [{ open: openAll, closed }, targets, jobTypes, limit, tiles] = await Promise.all([
    maintenanceList(db),
    canWork ? requestTargets(db) : Promise.resolve([]),
    canWork || canSetup ? listJobTypes(db, !canSetup) : Promise.resolve([]),
    canSetup ? approvalLimit(db) : Promise.resolve(null),
    canSetup ? tileMapping(db) : Promise.resolve(null),
  ]);
  // Tenant reports wait in their own list until staff accept or cancel them.
  const inbox = openAll.filter((r) => r.status === "RECEIVED");
  const open = openAll.filter((r) => r.status !== "RECEIVED");
  const t = await getTranslations("maintenance");
  const locale = await getLocale();
  const sar = (v: string | null) =>
    v === null ? "—" : <Money halalas={toHalalas(v)} locale={locale} />;
  const th = "p-1 text-start font-normal text-gray-600";

  const flags = (r: RequestRow) => (
    <span className="flex flex-wrap gap-1">
      {r.late && (
        <Badge tone="danger" testId="flag-late">
          {t("late")}
        </Badge>
      )}
      {r.overPrice && (
        <Badge tone="danger" testId="flag-over">
          {t("overPrice")}
        </Badge>
      )}
    </span>
  );

  const rows = (list: RequestRow[], testId: string) => (
    <table className="data-table">
      <thead>
        <tr>
          <th className={th}>{t("ticket")}</th>
          <th className={th}>{t("property")}</th>
          <th className={th}>{t("unit")}</th>
          <th className={th}>{t("jobType")}</th>
          <th className={th}>{t("status")}</th>
          <th className={th}>{t("raisedOn")}</th>
          <th className={th}>{t("contractor")}</th>
          <th className={th}>{t("cost")}</th>
          <th className={th}>{t("flags")}</th>
        </tr>
      </thead>
      <tbody>
        {list.map((r) => (
          <tr key={r.id} data-testid={testId} data-id={r.id} data-status={r.status}>
            <td className="p-1 whitespace-nowrap" dir="ltr">
              <span className="code" data-testid="request-ticket">
                {r.ticketNumber ?? "—"}
              </span>
            </td>
            <td className="p-1" dir="ltr">
              <PeekLink kind="request" id={r.id} href={`/maintenance/${r.id}`} className="link">
                {r.assetCode}
              </PeekLink>
            </td>
            <td className="p-1" dir="ltr">
              {r.unitCode ?? "—"}
            </td>
            <td className="p-1">
              <PeekLink kind="request" id={r.id} href={`/maintenance/${r.id}`} className="link">
                {r.jobType}
              </PeekLink>
              {r.source === "TENANT" && (
                <span className="block text-xs text-gray-600">{t("fromTenant")}</span>
              )}
            </td>
            <td className="p-1">
              <Badge tone={STATUS_TONE[r.status]}>{t(`statuses.${r.status}`)}</Badge>
            </td>
            <td className="p-1 whitespace-nowrap">{riyadhDateTime(r.createdAt)}</td>
            <td className="p-1">{r.contractorName ?? "—"}</td>
            <td className="p-1 whitespace-nowrap">{sar(r.finalCost ?? r.estimatedCost)}</td>
            <td className="p-1">{flags(r)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <section data-testid="page-maintenance" className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        lead={t("lead")}
        actions={
          <Link
            href="/maintenance/contractors"
            className="btn btn-secondary"
            data-testid="to-contractors"
          >
            {t("contractors")}
          </Link>
        }
      />

      {canWork &&
        (jobTypes.length === 0 ? (
          <p className="text-sm text-amber-800">{t("noJobTypes")}</p>
        ) : (
          <NewRequestForm targets={targets} jobTypes={jobTypes.filter((j) => j.active)} />
        ))}

      {inbox.length > 0 && (
        <Panel title={t("inboxTitle")} lead={t("inboxLead")} testId="tenant-inbox" flush>
          {rows(inbox, "inbox-row")}
        </Panel>
      )}

      <Panel title={t("openTitle")} lead={t("openLead")} testId="open-requests" flush>
        {open.length === 0 ? (
          <p className="p-5 text-sm text-gray-600">{t("noOpen")}</p>
        ) : (
          rows(open, "request-row")
        )}
      </Panel>

      <Panel title={t("closedTitle")} testId="closed-requests" flush>
        {closed.length === 0 ? (
          <p className="p-5 text-sm text-gray-600">{t("noClosed")}</p>
        ) : (
          rows(closed, "closed-request-row")
        )}
      </Panel>

      {canSetup && (
        <Panel title={t("setupTitle")} testId="maintenance-setup">
          <div className="flex flex-col gap-6">
            <ApprovalLimitForm limit={limit} />
            <JobTypesForm rows={jobTypes} />
            {tiles && <TenantTilesForm mapping={tiles} jobTypes={jobTypes} />}
          </div>
        </Panel>
      )}
    </section>
  );
}
