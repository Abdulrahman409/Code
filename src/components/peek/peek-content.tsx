import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AccessDenied } from "@/components/access-denied";
import { StatusBadge } from "@/components/classification/status-badge";
import { Money } from "@/components/money";
import { RecordActivity } from "@/components/review/activity-sections";
import { Badge, ReviewBadge } from "@/components/ui";
import { logPageDenied, pageAccess } from "@/lib/authz/guard";
import { can, type Permission } from "@/lib/authz/permissions";
import { classificationReport } from "@/lib/classification/service";
import { shareLens } from "@/lib/shares/lens";
import { cityName } from "@/lib/cities/list";
import { todayInRiyadh } from "@/lib/leases/dates";
import { isolateDate } from "@/lib/leases/format";
import { toHalalas } from "@/lib/leases/money";
import { assetSummary, expenseSummary, leaseSummary, requestSummary } from "@/lib/peek/summaries";
import {
  assetActivity,
  expenseActivity,
  leaseActivity,
  maintenanceActivity,
} from "@/lib/review/activity";
import type { PeekKind } from "./peek-link";

/** The latest changes shown in a drawer; the full page shows 20. */
const RECENT = 5;

/** Who may open each kind of summary: the same permission as its full page. */
const PERMISSION: Record<PeekKind, Permission> = {
  asset: "asset:read",
  lease: "asset:read",
  // Expenses and receipts: owner, manager and finance only (decided 17 December 2026).
  expense: "reports:read",
  request: "maintenance:read",
};

export function isPeekKind(kind: string): kind is PeekKind {
  return kind in PERMISSION;
}

/**
 * The read-only summary of one record (design gaps D16), shown in the drawer
 * or, when its address is opened directly, as a page of its own. Access is
 * checked here on the server, as on the full page; a record outside the
 * user's scope is refused and the refusal is logged.
 */
export async function PeekContent({ kind, id }: { kind: PeekKind; id: string }) {
  const { allowed, db, user } = await pageAccess(PERMISSION[kind], `peek-${kind}`);
  if (!allowed) return <AccessDenied />;
  const t = await getTranslations();
  const locale = await getLocale();
  const today = todayInRiyadh();
  const sar = (h: number | null) => (h === null ? "—" : <Money halalas={h} locale={locale} />);
  const denied = async () => {
    await logPageDenied(user, `peek-${kind}`);
    return <AccessDenied />;
  };

  if (kind === "asset") {
    const a = await assetSummary(db, user, id, today);
    if (!a) return denied();
    // Why the property is on the action list: its status, the proposed action
    // and what is at risk. Only for the roles that may open the classification.
    const ranked = can(user.role, "reports:read")
      ? (await classificationReport(db, today, a.id, await shareLens(user))).assets[0]
      : undefined;
    const atRisk: [string, number][] = ranked
      ? (
          [
            [t("peek.whyArrears"), ranked.arrearsHalalas],
            [t("peek.whyWhiteLand"), ranked.whiteLandFeeHalalas],
            [t("peek.whyVacant"), ranked.vacantFeeHalalas],
          ] as [string, number][]
        ).filter(([, halalas]) => halalas > 0)
      : [];
    return (
      <Summary
        lead={
          ranked && (
            <section
              className="rounded-md border border-line bg-gray-50 p-3 text-sm"
              data-testid="peek-why"
            >
              <h3 className="text-xs font-semibold text-gray-600">{t("peek.why")}</h3>
              <p className="mt-1.5 flex flex-wrap items-center gap-2">
                <StatusBadge status={ranked.status} />
                <span data-testid="peek-action">
                  {ranked.proposedAction ?? t("classification.unclassified")}
                </span>
              </p>
              {atRisk.length > 0 && (
                <dl className="mt-2 flex flex-col gap-1" data-testid="peek-at-risk">
                  {atRisk.map(([label, halalas]) => (
                    <div key={label} className="flex items-baseline justify-between gap-3">
                      <dt className="text-gray-600">{label}</dt>
                      <dd dir="ltr" className="tabular-nums">
                        {sar(halalas)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          )
        }
        kind={t("peek.kinds.asset")}
        title={
          a.name ? (
            <>
              {a.name} <span className="code text-sm font-normal text-gray-600">{a.code}</span>
            </>
          ) : (
            <span className="code">{a.code}</span>
          )
        }
        badge={
          <ReviewBadge status={a.reviewStatus} label={t(`assets.reviewStatus.${a.reviewStatus}`)} />
        }
        fullHref={`/assets/${a.id}`}
        openLabel={t("peek.openFull")}
        fields={[
          [t("assets.type"), t(`assets.types.${a.type}`)],
          [t("assets.city"), [cityName(a.city, locale), a.district].filter(Boolean).join(" · ")],
          [t(a.shares ? "shares.leadOwner" : "assets.owner"), a.owner ?? "—"],
          ...(a.shares
            ? [
                [
                  t("shares.holders"),
                  a.shares.rows
                    .map(
                      (r) =>
                        `${r.name} (${t("shares.partOf", { parts: r.parts, total: a.shares!.total })})`,
                    )
                    .join(locale === "ar" ? "، " : ", "),
                  "peek-shares",
                ] as Field,
              ]
            : []),
          [t("assets.agent"), a.agent ?? t("assets.unassigned")],
          [
            t("peek.units"),
            t("peek.unitsValue", { leased: a.leased, total: a.units }),
            "peek-units",
          ],
          [t("peek.rentThisYear"), sar(a.rentThisYear), "peek-rent"],
          [t("peek.arrears"), sar(a.arrears), "peek-arrears"],
          ...(a.openRequests === null
            ? []
            : [[t("peek.openRequests"), String(a.openRequests), "peek-requests"] as Field]),
          ...(a.compliance === null
            ? []
            : [
                [
                  t("peek.compliance"),
                  t("peek.complianceValue", a.compliance),
                  "peek-compliance",
                ] as Field,
              ]),
        ]}
        activity={
          <RecordActivity
            db={db}
            activity={assetActivity(db, a.id, RECENT)}
            testId="peek-activity"
            inline
            open
          />
        }
      />
    );
  }

  if (kind === "lease") {
    const l = await leaseSummary(db, user, id, today);
    if (!l) return denied();
    return (
      <Summary
        kind={t("peek.kinds.lease")}
        title={
          <>
            <span className="code">{l.assetCode}</span> · <span className="code">{l.unitCode}</span>
          </>
        }
        badge={
          l.expiry ? (
            <Badge tone={l.expiry === "ended" ? "danger" : "warning"} testId="peek-expiry">
              {t(`leases.expiry.${l.expiry}`)}
            </Badge>
          ) : null
        }
        fullHref={`/assets/${l.assetId}/units/${l.unitId}/leases/${l.id}`}
        openLabel={t("peek.openFull")}
        fields={[
          [t("leases.tenantName"), <bdi key="n">{l.tenantName}</bdi>],
          [
            t("leases.term"),
            t("cases.leaseTerm", { from: isolateDate(l.startDate), to: isolateDate(l.endDate) }),
          ],
          [t("peek.annualRent"), sar(l.annualRent)],
          [t("leases.paymentFrequency"), t(`leases.frequencies.${l.paymentFrequency}`)],
          [t("leases.collected"), sar(l.collected), "peek-collected"],
          [t("leases.arrears"), sar(l.arrears), "peek-arrears"],
          [
            t("peek.case"),
            l.caseStage ? (
              <Link href={`/cases/${l.id}`} className="link" key="c">
                {t(`cases.stages.${l.caseStage}`)}
              </Link>
            ) : (
              t("peek.noCase")
            ),
            "peek-case",
          ],
        ]}
        activity={
          <RecordActivity
            db={db}
            activity={leaseActivity(db, l.id, RECENT)}
            testId="peek-activity"
            inline
            open
          />
        }
      />
    );
  }

  if (kind === "expense") {
    const e = await expenseSummary(db, id);
    if (!e) return denied();
    return (
      <Summary
        kind={t("peek.kinds.expense")}
        title={t(`expenses.types.${e.type}`)}
        fullHref={`/assets/${e.assetId}#expenses`}
        openLabel={t("peek.openAsset", { code: e.assetCode })}
        fields={[
          [
            t("peek.property"),
            <span className="code" key="c">
              {e.assetCode}
            </span>,
          ],
          [t("expenses.date"), isolateDate(e.date)],
          [t("expenses.amount"), sar(e.amount), "peek-amount"],
          [t("expenses.note"), e.note ? <bdi key="n">{e.note}</bdi> : "—"],
          [t("expenses.recordedBy"), e.recordedBy ?? "—"],
          [
            t("expenses.receipts"),
            e.receipts.length === 0
              ? t("expenses.noReceipt")
              : e.receipts.map((r, i) => (
                  <a
                    key={r}
                    href={`/api/attachments/${r}`}
                    target="_blank"
                    rel="noopener"
                    className="link me-2"
                    data-testid="peek-receipt"
                  >
                    {t("expenses.receipt")}
                    {e.receipts.length > 1 ? ` ${i + 1}` : ""}
                  </a>
                )),
          ],
        ]}
        activity={
          <RecordActivity
            db={db}
            activity={expenseActivity(db, e.id, RECENT)}
            testId="peek-activity"
            inline
            open
          />
        }
      />
    );
  }

  const r = await requestSummary(db, id);
  if (!r) return denied();
  const cost = r.finalCost ?? r.estimatedCost;
  return (
    <Summary
      kind={t("peek.kinds.request")}
      title={r.jobType}
      badge={
        <span className="flex gap-1.5">
          <Badge tone={r.status === "CANCELLED" ? "neutral" : "info"} testId="peek-status">
            {t(`maintenance.statuses.${r.status}`)}
          </Badge>
          {r.late && (
            <Badge tone="danger" testId="peek-late">
              {t("maintenance.late")}
            </Badge>
          )}
        </span>
      }
      fullHref={`/maintenance/${r.id}`}
      openLabel={t("peek.openFull")}
      fields={[
        [
          t("maintenance.ticket"),
          r.ticketNumber ? (
            <bdi dir="ltr" className="code" key="t">
              #{r.ticketNumber}
            </bdi>
          ) : (
            "—"
          ),
          "peek-ticket",
        ],
        [
          t("maintenance.property"),
          <span key="p">
            <span className="code">{r.assetCode}</span>
            {" · "}
            {r.unitCode ? (
              <span className="code">{r.unitCode}</span>
            ) : (
              t("maintenance.wholeProperty")
            )}
          </span>,
        ],
        [t("maintenance.raisedOn"), isolateDate(r.createdAt.toISOString().slice(0, 10))],
        [t("activity.sources.label"), t(`activity.sources.${r.source}`)],
        [t("maintenance.contractor"), r.contractorName ?? "—"],
        [
          r.finalCost ? t("maintenance.finalCost") : t("maintenance.estimatedCost"),
          cost ? sar(toHalalas(cost)) : "—",
          "peek-cost",
        ],
      ]}
      activity={
        <RecordActivity
          db={db}
          activity={maintenanceActivity(db, r.id, RECENT)}
          testId="peek-activity"
          inline
          open
        />
      }
    />
  );
}

type Field = [label: string, value: ReactNode, testId?: string];

function Summary({
  kind,
  title,
  badge,
  fields,
  fullHref,
  openLabel,
  activity,
  lead,
}: {
  /** Shown above the fields: what the reader came to this record for. */
  lead?: ReactNode;
  kind: string;
  title: ReactNode;
  badge?: ReactNode;
  fields: Field[];
  fullHref: string;
  openLabel: string;
  activity: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5" data-testid="peek">
      <div className="flex flex-col gap-1">
        <p className="text-xs text-gray-600">{kind}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="card-title" data-testid="peek-title">
            {title}
          </h2>
          {badge}
        </div>
      </div>
      {lead}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
        {fields.map(([label, value, testId]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-xs text-gray-600">{label}</dt>
            <dd data-testid={testId}>{value}</dd>
          </div>
        ))}
      </dl>
      <Link href={fullHref} className="btn btn-primary self-start" data-testid="peek-open">
        {openLabel}
      </Link>
      <div className="border-t border-gray-200 pt-4">{activity}</div>
    </div>
  );
}
