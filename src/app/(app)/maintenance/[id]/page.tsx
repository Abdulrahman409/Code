import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/access-denied";
import {
  CancelForm,
  DoneForm,
  OrderForm,
  StepButton,
  VisitForm,
} from "@/components/maintenance/request-forms";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { formatSar } from "@/lib/leases/format";
import { toHalalas } from "@/lib/leases/money";
import { riyadhDateTime, riyadhInputValue, STATUS_TONE } from "@/lib/maintenance/format";
import { contractorChoices, requestDetail } from "@/lib/maintenance/queries";
import { approvalLimit } from "@/lib/settings/service";
import { Money } from "@/components/money";
import { RecordActivity } from "@/components/review/activity-sections";
import { maintenanceActivity } from "@/lib/review/activity";

/** One maintenance request: what is wrong, its work order, and the next step. */
export default async function MaintenanceRequestPage({ params }: PageProps<"/maintenance/[id]">) {
  const { allowed, db, user } = await pageAccess("maintenance:read", "maintenance");
  if (!allowed) return <AccessDenied />;
  const { id } = await params;
  const now = new Date();
  const r = await requestDetail(db, id, now);
  if (!r) {
    await logPageDenied(user, "maintenanceRequest");
    return <AccessDenied />;
  }
  const t = await getTranslations("maintenance");
  const tl = await getTranslations("tenantLink");
  const locale = await getLocale();
  const sar = (v: string | null) =>
    v === null ? "—" : <Money halalas={toHalalas(v)} locale={locale} />;
  const canWork = can(user.role, "maintenance:work");
  const canApprove = can(user.role, "maintenance:approve");
  const [contractors, limit] =
    canWork && r.status === "ACCEPTED"
      ? await Promise.all([contractorChoices(db, r.jobTypeId), approvalLimit(db)])
      : [[], null];

  const line = (label: string, value: ReactNode, testId?: string) => (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-gray-600">{label}</dt>
      <dd data-testid={testId}>{value}</dd>
    </div>
  );
  const who = (name: string | null) => (name ? ` · ${name}` : "");

  return (
    <section data-testid="page-request" data-status={r.status} className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/maintenance" className="text-xs text-gray-500 hover:text-brand">
          {t("title")}
        </Link>
        <PageHeader
          title={
            <>
              {r.ticketNumber && (
                <>
                  <bdi dir="ltr" className="code" data-testid="request-ticket">
                    #{r.ticketNumber}
                  </bdi>{" "}
                  ·{" "}
                </>
              )}
              {r.jobType} · <span dir="ltr">{r.assetCode}</span>
              {r.unitCode && (
                <>
                  {" "}
                  · <span dir="ltr">{r.unitCode}</span>
                </>
              )}
            </>
          }
          actions={
            <span className="flex flex-wrap gap-1">
              <Badge tone={STATUS_TONE[r.status]} testId="request-status">
                {t(`statuses.${r.status}`)}
              </Badge>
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
          }
        />
      </div>

      <Panel title={t("problem")}>
        <dl className="grid gap-4 sm:grid-cols-3">
          {line(
            t("description"),
            <span className="whitespace-pre-line">{r.description}</span>,
            "request-description",
          )}
          {line(
            t("raisedOn"),
            <>
              {riyadhDateTime(r.createdAt)}
              {r.source === "TENANT" ? ` · ${t("fromTenant")}` : who(r.createdBy)}
            </>,
          )}
          {r.category &&
            line(t("tenantCategory"), tl(`categories.${r.category}`), "request-category")}
          {r.reporterName &&
            canWork &&
            line(t("reporterName"), <bdi>{r.reporterName}</bdi>, "request-reporter")}
          {r.tenantPhone &&
            canWork &&
            line(t("tenantPhone"), <span dir="ltr">{r.tenantPhone}</span>)}
          {r.acceptedAt &&
            r.source === "TENANT" &&
            line(
              t("acceptedOn"),
              <>
                {riyadhDateTime(r.acceptedAt)}
                {who(r.acceptedBy)}
              </>,
            )}
        </dl>
        {r.photos.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-3" data-testid="request-photos">
            {r.photos.map((p) => (
              <a key={p.id} href={`/api/attachments/${p.id}`} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route */}
                <img
                  src={`/api/attachments/${p.id}`}
                  alt={t("photoAlt")}
                  className="size-28 rounded-md border border-line object-cover"
                />
              </a>
            ))}
          </div>
        )}
      </Panel>

      {(r.contractorId || r.status === "CANCELLED") && (
        <Panel title={t("workOrder")} testId="work-order">
          <dl className="grid gap-4 sm:grid-cols-3">
            {r.contractorId &&
              line(
                t("contractor"),
                <Link href={`/maintenance/contractors/${r.contractorId}`} className="link">
                  {r.contractorName}
                </Link>,
                "order-contractor",
              )}
            {r.estimatedCost && line(t("estimatedCost"), sar(r.estimatedCost), "order-estimate")}
            {r.contractorId &&
              line(t("agreedPrice"), r.agreedPrice ? sar(r.agreedPrice) : t("noRateShort"))}
            {r.approvedAt &&
              line(
                t("approvedOn"),
                <>
                  {riyadhDateTime(r.approvedAt)}
                  {who(r.approvedBy)}
                </>,
                "order-approved",
              )}
            {r.sentAt && line(t("sentOn"), riyadhDateTime(r.sentAt), "order-sent")}
            {r.due && line(t("visitDue"), riyadhDateTime(r.due), "order-due")}
            {r.visitedAt && line(t("visitedAt"), riyadhDateTime(r.visitedAt), "order-visited")}
            {r.finalCost && line(t("finalCost"), sar(r.finalCost), "order-final")}
            {r.doneAt && line(t("doneOn"), riyadhDateTime(r.doneAt))}
            {r.invoice &&
              line(
                t("invoice"),
                <a
                  href={`/api/attachments/${r.invoice.id}`}
                  className="link"
                  data-testid="order-invoice"
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("openInvoice")}
                </a>,
              )}
            {r.expenseId &&
              line(
                t("expense"),
                <Link
                  href={`/assets/${r.assetId}#expenses`}
                  className="link"
                  data-testid="order-expense"
                >
                  {t("expenseAdded")}
                </Link>,
              )}
            {r.status === "CANCELLED" &&
              line(
                t("cancelReason"),
                <>
                  {r.cancelReason}
                  <span className="block text-xs text-gray-600">
                    {riyadhDateTime(r.cancelledAt)}
                    {who(r.cancelledBy)}
                  </span>
                </>,
                "cancel-reason",
              )}
          </dl>
        </Panel>
      )}

      {r.open && (canWork || canApprove) && (
        <Panel title={t("nextStep")} testId="next-step">
          <div className="flex flex-col gap-5">
            {r.status === "RECEIVED" && canWork && (
              <StepButton
                requestId={r.id}
                step="accept"
                label={t("accept")}
                testId="accept-submit"
              />
            )}
            {r.status === "ACCEPTED" &&
              canWork &&
              (contractors.length === 0 ? (
                <p className="text-sm text-amber-800" data-testid="no-contractors">
                  {t("noContractors")}
                </p>
              ) : (
                <OrderForm
                  requestId={r.id}
                  contractors={contractors}
                  limitText={
                    limit === null
                      ? t("limitUnset")
                      : t("limitText", { limit: formatSar(toHalalas(limit), locale) })
                  }
                />
              ))}
            {r.status === "WAITING_APPROVAL" &&
              (canApprove ? (
                <StepButton
                  requestId={r.id}
                  step="approve"
                  label={t("approve")}
                  testId="approve-submit"
                />
              ) : (
                <p className="text-sm text-gray-700" data-testid="waiting-manager">
                  {t("waitingManager")}
                </p>
              ))}
            {r.status === "SENT" && canWork && (
              <VisitForm requestId={r.id} now={riyadhInputValue(now)} />
            )}
            {r.status === "VISITED" && canWork && <DoneForm requestId={r.id} />}
            {canWork && <CancelForm requestId={r.id} />}
          </div>
        </Panel>
      )}

      <RecordActivity db={db} activity={maintenanceActivity(db, r.id)} />
    </section>
  );
}
