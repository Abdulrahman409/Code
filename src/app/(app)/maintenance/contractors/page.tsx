import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ContractorForm, RateForm } from "@/components/maintenance/contractor-forms";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { pageAccess } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";
import { formatSar } from "@/lib/leases/format";
import { toHalalas } from "@/lib/leases/money";
import { listJobTypes } from "@/lib/maintenance/job-types";
import { contractorList } from "@/lib/maintenance/queries";
import { Money } from "@/components/money";

/**
 * Contractors (after-pilot item 1): agreed prices and response times per job
 * type, and each contractor's record of late visits and costs above the
 * agreed price. The portfolio manager keeps the list.
 */
export default async function ContractorsPage() {
  const { allowed, db, user } = await pageAccess("maintenance:read", "contractors");
  if (!allowed) return <AccessDenied />;
  const canManage = can(user.role, "contractor:manage");
  // Phone numbers are for the people who call contractors.
  const showPhone = can(user.role, "maintenance:work");
  const [list, jobTypes] = await Promise.all([
    contractorList(db),
    canManage ? listJobTypes(db, true) : Promise.resolve([]),
  ]);
  const t = await getTranslations("contractors");
  const locale = await getLocale();
  const th = "p-1 text-start font-normal text-gray-600";

  return (
    <section data-testid="page-contractors" className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/maintenance" className="text-xs text-gray-500 hover:text-brand">
          {t("back")}
        </Link>
        <PageHeader title={t("title")} lead={t("lead")} />
      </div>

      {canManage && (
        <Panel testId="contractor-add">
          <ContractorForm />
        </Panel>
      )}

      {list.length === 0 && <p className="text-sm text-gray-600">{t("empty")}</p>}

      {list.map((c) => (
        <Panel
          key={c.id}
          testId="contractor-card"
          title={
            <Link
              href={`/maintenance/contractors/${c.id}`}
              className="link"
              data-testid="contractor-name"
            >
              {c.name}
            </Link>
          }
          lead={
            <>
              {showPhone && c.phone && <span dir="ltr">{c.phone}</span>}
              {c.note && <span className="ms-2">{c.note}</span>}
            </>
          }
          actions={!c.active && <Badge tone="neutral">{t("inactive")}</Badge>}
        >
          <div className="flex flex-col gap-4" data-contractor={c.name}>
            <dl className="flex flex-wrap gap-6 text-sm">
              <div>
                <dt className="text-xs text-gray-600">{t("done")}</dt>
                <dd data-testid="stat-done">{c.done}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-600">{t("open")}</dt>
                <dd data-testid="stat-open">{c.open}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-600">{t("late")}</dt>
                <dd
                  data-testid="stat-late"
                  className={c.late > 0 ? "font-semibold text-red-700" : ""}
                >
                  {c.late}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-gray-600">{t("overPrice")}</dt>
                <dd
                  data-testid="stat-over"
                  className={c.overPrice > 0 ? "font-semibold text-red-700" : ""}
                >
                  {c.overPrice}
                  {c.overHalalas > 0 && (
                    <span className="ms-1 text-xs">
                      (+{<Money halalas={c.overHalalas} locale={locale} />})
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            {c.rates.length === 0 ? (
              <p className="text-sm text-gray-600">{t("noRates")}</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th className={th}>{t("jobType")}</th>
                    <th className={th}>{t("agreedPrice")}</th>
                    <th className={th}>{t("responseHours")}</th>
                  </tr>
                </thead>
                <tbody>
                  {c.rates.map((r) => (
                    <tr key={r.jobTypeId} data-testid="rate-row" data-job={r.jobType}>
                      <td className="p-1">{r.jobType}</td>
                      <td className="p-1 whitespace-nowrap">
                        {<Money halalas={toHalalas(r.agreedPrice)} locale={locale} />}
                      </td>
                      <td className="p-1">{t("hours", { hours: r.responseHours })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {canManage && (
              <>
                <RateForm contractorId={c.id} jobTypes={jobTypes} />
                <ContractorForm
                  initial={{
                    id: c.id,
                    name: c.name,
                    phone: c.phone,
                    note: c.note,
                    active: c.active,
                  }}
                />
              </>
            )}
          </div>
        </Panel>
      ))}
    </section>
  );
}
