import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { CloseCaseForm, ContactForm, OpenCaseButton } from "@/components/cases/case-forms";
import { Badge, PageHeader, Panel } from "@/components/ui";
import { RecordActivity } from "@/components/review/activity-sections";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { caseActivity } from "@/lib/review/activity";
import { can } from "@/lib/authz/permissions";
import { caseContacts, closedDay, leaseCaseState } from "@/lib/cases/queries";
import { daysOverdue, outstanding } from "@/lib/leases/arrears";
import { todayInRiyadh } from "@/lib/leases/dates";
import { formatSar, isolateDate } from "@/lib/leases/format";
import { maxUploadBytes } from "@/lib/storage/file-type";
import { Money } from "@/components/money";

/**
 * One lease's arrears case file (after-pilot item 3): the rent overdue, the
 * open case with its contacts in date order, the forms to record a contact
 * and close the case, and earlier closed cases.
 */
export default async function CasePage({ params }: PageProps<"/cases/[leaseId]">) {
  const { leaseId } = await params;
  const { allowed, db, user } = await pageAccess("case:read", "case");
  if (!allowed) return <AccessDenied />;
  const today = todayInRiyadh();
  const state = await leaseCaseState(db, leaseId, today);
  if (!state) {
    await logPageDenied(user, "case");
    return <AccessDenied />;
  }
  const t = await getTranslations("cases");
  const locale = await getLocale();
  const sar = (h: number) => <Money halalas={h} locale={locale} />;
  const th = "p-1 text-start font-normal text-gray-600";

  const current = state.current;
  const contacts = await caseContacts(db, [
    ...(current?.saved ? [current.id] : []),
    ...state.closedCases.map((c) => c.id),
  ]);
  const work = can(user.role, "case:work");
  const close = can(user.role, "case:close");
  const totalOverdue = state.overdue.reduce((s, p) => s + outstanding(p), 0);

  const contactList = (caseId: string) => {
    const list = contacts.filter((c) => c.caseId === caseId);
    if (list.length === 0) return <p className="text-sm text-gray-600">{t("noContacts")}</p>;
    return (
      <ol className="flex flex-col gap-3" data-testid="contact-list">
        {list.map((c) => (
          <li
            key={c.id}
            className="border-s-2 border-line ps-3"
            data-testid="contact-item"
            data-type={c.type}
          >
            <p className="text-sm">
              <span className="font-semibold">{t(`contactTypes.${c.type}`)}</span>
              <span className="text-gray-600"> · {isolateDate(c.date)}</span>
              {c.by && <span className="text-gray-600"> · {c.by}</span>}
            </p>
            <p className="text-sm whitespace-pre-line" data-testid="contact-note">
              {c.note}
            </p>
            {c.nextStep && (
              <p className="text-xs text-gray-600">
                {t("nextStep")}: {c.nextStep}
                {c.nextStepDue && ` · ${t("dueOn", { date: isolateDate(c.nextStepDue) })}`}
              </p>
            )}
            {c.files.map((f) => (
              <a
                key={f.id}
                href={`/api/attachments/${f.id}`}
                className="link text-xs"
                data-testid="notice-file"
                target="_blank"
                rel="noreferrer"
              >
                {t("noticeFile")}
              </a>
            ))}
          </li>
        ))}
      </ol>
    );
  };

  return (
    <section data-testid="page-case" className="flex flex-col gap-6">
      <PageHeader
        title={t("caseTitle", { asset: state.asset.code, unit: state.unit.code })}
        lead={
          <>
            {state.lease.tenantName} ·{" "}
            {t("leaseTerm", {
              from: isolateDate(state.lease.startDate),
              to: isolateDate(state.lease.endDate),
            })}
          </>
        }
        actions={
          <>
            <Link href="/cases" className="btn">
              {t("backToList")}
            </Link>
            <Link
              href={`/assets/${state.asset.id}/units/${state.unit.id}/leases/${state.lease.id}`}
              className="btn"
            >
              {t("openLease")}
            </Link>
          </>
        }
      />

      <Panel
        title={t("overdueTitle")}
        lead={
          state.overdue.length
            ? t("overdueTotal", { amount: formatSar(totalOverdue, locale) })
            : undefined
        }
        testId="case-overdue"
        flush
      >
        {state.overdue.length === 0 ? (
          <p className="p-5 text-sm text-gray-600">{t("nothingOverdue")}</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th className={th}>{t("dueDate")}</th>
                <th className={th}>{t("amountDue")}</th>
                <th className={th}>{t("collected")}</th>
                <th className={th}>{t("outstanding")}</th>
                <th className={th}>{t("daysLate")}</th>
              </tr>
            </thead>
            <tbody>
              {state.overdue.map((p) => (
                <tr key={p.dueDate} data-testid="overdue-line">
                  <td className="p-1 whitespace-nowrap">{isolateDate(p.dueDate)}</td>
                  <td className="p-1 whitespace-nowrap">{sar(p.amountDue)}</td>
                  <td className="p-1 whitespace-nowrap">{sar(p.amountCollected)}</td>
                  <td className="p-1 font-semibold whitespace-nowrap">{sar(outstanding(p))}</td>
                  <td className="p-1">{daysOverdue(p, today)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel
        title={t("currentTitle")}
        testId="current-case"
        actions={current && close ? <CloseCaseForm leaseId={state.lease.id} /> : undefined}
      >
        {!current ? (
          <div className="flex flex-col gap-3" data-testid="no-case">
            <p className="text-sm text-gray-600">{t("noOpenCase")}</p>
            {state.mayOpen && work && <OpenCaseButton leaseId={state.lease.id} />}
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-gray-600">{t("stage")}</dt>
                <dd data-testid="current-stage" data-stage={current.stage}>
                  <Badge
                    tone={
                      current.stage === "NOTICE"
                        ? "danger"
                        : current.stage === "OPEN"
                          ? "warning"
                          : "info"
                    }
                  >
                    {t(`stages.${current.stage}`)}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-gray-600">{t("openedOn")}</dt>
                <dd data-testid="current-opened" data-automatic={current.automatic ? "1" : "0"}>
                  {isolateDate(current.openedOn)} ·{" "}
                  {current.automatic ? t("automatic") : t("byHand")}
                </dd>
              </div>
              <div>
                <dt className="text-gray-600">{t("nextStep")}</dt>
                <dd data-testid="current-next-step">
                  {current.nextStep ?? "—"}
                  {current.nextStepDue && (
                    <span className="block text-xs text-gray-600">
                      {t(current.nextStepDue < today ? "dueWasOn" : "dueOn", {
                        date: isolateDate(current.nextStepDue),
                      })}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            {!current.saved && (
              <p className="text-xs text-gray-600" data-testid="case-pending">
                {t("pendingNote", { days: state.threshold ?? 0 })}
              </p>
            )}
            {current.saved && contactList(current.id)}
            {work && (
              <div className="border-t border-line pt-4">
                <h3 className="mb-3 text-sm font-semibold">{t("recordContact")}</h3>
                <ContactForm
                  leaseId={state.lease.id}
                  stage={current.stage === "CLOSED" ? "OPEN" : current.stage}
                  today={today}
                  maxMb={Math.round(maxUploadBytes() / 1024 / 1024)}
                />
              </div>
            )}
          </div>
        )}
      </Panel>

      {state.closedCases.length > 0 && (
        <Panel title={t("closedTitle")} testId="earlier-cases">
          <div className="flex flex-col gap-5">
            {state.closedCases.map((c) => (
              <details key={c.id} data-testid="earlier-case">
                <summary className="cursor-pointer text-sm">
                  {t("closedSummary", {
                    opened: isolateDate(c.openedOn.toISOString().slice(0, 10)),
                    closed: isolateDate(closedDay(c.closedAt!)),
                    reason: c.closeReason ? t(`reasons.${c.closeReason}`) : "—",
                  })}
                </summary>
                <div className="mt-3 flex flex-col gap-3">
                  {c.closeNote && <p className="text-sm text-gray-700">{c.closeNote}</p>}
                  {contactList(c.id)}
                </div>
              </details>
            ))}
          </div>
        </Panel>
      )}

      <RecordActivity db={db} activity={caseActivity(db, state.lease.id)} />
    </section>
  );
}
