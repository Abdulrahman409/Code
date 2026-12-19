import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/access-denied";
import { PageHeader } from "@/components/ui";
import { CollectionForm } from "@/components/leases/collection-form";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { fromHalalas } from "@/lib/leases/money";
import { lineStatus, unitLeases } from "@/lib/leases/queries";
import { Money } from "@/components/money";
import { RecordActivity } from "@/components/review/activity-sections";
import { leaseActivity } from "@/lib/review/activity";

/**
 * One lease: its fields, payment schedule, collections and arrears ageing
 * (FR-07, FR-09). Figures are worked out from the payments each time.
 */
export default async function LeasePage({
  params,
}: PageProps<"/assets/[id]/units/[unitId]/leases/[leaseId]">) {
  const { id, unitId, leaseId } = await params;
  const { user, allowed, db } = await pageAccess("asset:read", "lease");
  if (!allowed) return <AccessDenied />;
  const unit = await db.unit.findFirst({ where: { id: unitId, assetId: id } });
  if (!unit) return <AccessDenied />;
  const today = todayInRiyadh();
  const lease = (await unitLeases(db, unit.id, today)).find((l) => l.id === leaseId);
  if (!lease) return <AccessDenied />;

  const t = await getTranslations();
  const locale = await getLocale();
  const sar = (h: number) => <Money halalas={h} locale={locale} />;
  const canWrite = can(user.role, "lease:write");
  const card = "card panel";
  const unitHref = `/assets/${id}/units/${unit.id}`;
  const row = (label: string, value: ReactNode, testId?: string) => (
    <>
      <dt className="text-gray-600">{label}</dt>
      <dd data-testid={testId}>{value || "—"}</dd>
    </>
  );

  return (
    <section data-testid="page-lease" className="flex flex-col gap-6">
      <div>
        <Link href={unitHref} className="link">
          {t("leases.unitTitle")} <bdi dir="ltr">{unit.code}</bdi>
        </Link>
        <div className="flex items-center justify-between">
          <PageHeader title={t("leases.leaseTitle")} />
          {canWrite && (
            <Link
              href={`${unitHref}/leases/${lease.id}/edit`}
              data-testid="edit-lease"
              className="link"
            >
              {t("leases.edit")}
            </Link>
          )}
        </div>
      </div>

      <dl className={`card p-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2`}>
        {row(t("leases.tenantName"), lease.tenantName, "lease-tenant")}
        {row(t("leases.startDate"), isolateDate(lease.startDate))}
        {row(t("leases.endDate"), isolateDate(lease.endDate))}
        {row(t("leases.annualRent"), sar(lease.annualRent), "lease-rent")}
        {row(t("leases.paymentFrequency"), t(`leases.frequencies.${lease.paymentFrequency}`))}
        {row(
          t("leases.ejarContractNumber"),
          lease.ejarContractNumber && (
            <bdi dir="ltr" className="code">
              {lease.ejarContractNumber}
            </bdi>
          ),
        )}
        {row(t("leases.termRent"), sar(lease.termRent), "lease-term-rent")}
        {row(t("leases.collected"), sar(lease.collected), "lease-collected")}
        {row(
          t("leases.alert"),
          lease.expiry ? t(`leases.expiry.${lease.expiry}`) : null,
          "lease-alert",
        )}
      </dl>

      <div className={card} data-testid="ageing">
        <h2 className="panel-title">{t("leases.ageingTitle", { date: isolateDate(today) })}</h2>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(["upTo90", "upTo365", "over365", "total"] as const).map((k) => (
            <div key={k} className="rounded bg-gray-50 p-2">
              <dt className="text-xs text-gray-600">{t(`leases.ageing.${k}`)}</dt>
              <dd className="font-semibold" data-testid={`ageing-${k}`}>
                {sar(lease.ageing[k])}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className={card} data-testid="schedule">
        <h2 className="panel-title">{t("leases.scheduleTitle")}</h2>
        <table className="data-table">
          <thead>
            <tr>
              <th className="p-1 text-start">{t("leases.dueDate")}</th>
              <th className="p-1 text-start">{t("leases.amountDue")}</th>
              <th className="p-1 text-start">{t("leases.amountCollected")}</th>
              <th className="p-1 text-start">{t("leases.collectionDate")}</th>
              <th className="p-1 text-start">{t("leases.owed")}</th>
              <th className="p-1 text-start">{t("leases.daysOverdue")}</th>
              {canWrite && <th />}
            </tr>
          </thead>
          <tbody>
            {lease.lines.map((p) => {
              const status = lineStatus(p, today);
              return (
                <tr key={p.id} className="align-top" data-testid="payment-row" data-due={p.dueDate}>
                  <td className="p-1">{isolateDate(p.dueDate)}</td>
                  <td className="p-1" data-testid="payment-due">
                    {sar(p.amountDue)}
                  </td>
                  <td className="p-1" data-testid="payment-collected">
                    {sar(p.amountCollected)}
                  </td>
                  <td className="p-1">{isolateDate(p.collectionDate)}</td>
                  <td className="p-1" data-testid="payment-owed">
                    {sar(status.owed)}
                  </td>
                  <td className="p-1" data-testid="payment-days">
                    {status.daysOverdue || "—"}
                  </td>
                  {canWrite && (
                    <td className="p-1">
                      {status.owed > 0 && (
                        <CollectionForm
                          paymentId={p.id}
                          owed={fromHalalas(status.owed)}
                          today={today}
                        />
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <RecordActivity db={db} activity={leaseActivity(db, lease.id)} />
    </section>
  );
}
