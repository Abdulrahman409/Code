import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ReviewActions } from "@/components/review/review-actions";
import { can } from "@/lib/authz/permissions";
import { pageAccess } from "@/lib/authz/guard";
import { fieldLabel, fieldValue, referencedIds } from "@/lib/review/display";
import { changesSinceApproval } from "@/lib/review/service";

/**
 * One asset under review: what changed since its last approval, who changed
 * it, and the approve and return actions.
 */
export default async function ReviewAssetPage({ params }: PageProps<"/review/[assetId]">) {
  const { assetId } = await params;
  const { user, allowed, db } = await pageAccess("review:read", "review-asset");
  if (!allowed) return <AccessDenied />;
  const asset = await db.asset.findFirst({ where: { id: assetId } });
  if (!asset) return <AccessDenied />;

  const t = await getTranslations();
  const locale = await getLocale();
  const { changes, changedBy, lastChangeId } = await changesSinceApproval(db, asset);

  const units = await db.unit.findMany({
    where: { assetId: asset.id },
    select: { id: true, code: true },
  });
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { id: true, unitId: true },
  });
  const unitCode = new Map(units.map((u) => [u.id, u.code]));
  const leaseUnit = new Map(leases.map((l) => [l.id, unitCode.get(l.unitId) ?? ""]));

  const ids = referencedIds(changes);
  for (const c of changes) if (c.userId) ids.users.add(c.userId);
  for (const id of [asset.submittedById, asset.approvedById, asset.returnedById]) {
    if (id) ids.users.add(id);
  }
  const [owners, agents, users] = await Promise.all([
    db.owner.findMany({ where: { id: { in: [...ids.owners] } }, select: { id: true, name: true } }),
    db.agent.findMany({ where: { id: { in: [...ids.agents] } }, select: { id: true, name: true } }),
    db.user.findMany({ where: { id: { in: [...ids.users] } }, select: { id: true, name: true } }),
  ]);
  const names = {
    owners: new Map(owners.map((o) => [o.id, o.name])),
    agents: new Map(agents.map((a) => [a.id, a.name])),
    users: new Map(users.map((u) => [u.id, u.name])),
  };
  const who = (id: string | null) => (id ? (names.users.get(id) ?? "—") : "—");
  const date = (d: Date | null) =>
    d === null
      ? "—"
      : new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Riyadh",
        }).format(d);
  const what = (entity: string, entityId: string) => {
    if (entity === "Unit") return t("review.entity.Unit", { code: unitCode.get(entityId) ?? "" });
    if (entity === "Lease")
      return t("review.entity.Lease", { code: leaseUnit.get(entityId) ?? "" });
    if (entity === "Asset") return t("review.entity.Asset");
    return t("review.entity.details");
  };

  const pending = asset.reviewStatus === "PENDING";
  const mayAct = pending && can(user.role, "review:act");
  // Someone else must approve a portfolio manager's own changes (decided 15 December 2026).
  const ownChanges = user.role === "PORTFOLIO_MANAGER" && changedBy.has(user.userId);
  const card = "rounded-lg bg-white p-4 shadow-sm";

  return (
    <section data-testid="page-review-asset" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">
          {t("review.assetTitle")} · <span dir="ltr">{asset.code}</span>
        </h1>
        <Link href={`/assets/${asset.id}`} className="text-brand underline">
          {t("review.openAsset")}
        </Link>
      </div>

      <div className={card}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
          <dt className="text-gray-600">{t("assets.status")}</dt>
          <dd data-testid="review-status">{t(`assets.reviewStatus.${asset.reviewStatus}`)}</dd>
          <dt className="text-gray-600">{t("review.sentBy")}</dt>
          <dd>
            {who(asset.submittedById)} · {date(asset.submittedAt)}
          </dd>
          <dt className="text-gray-600">{t("review.lastApproved")}</dt>
          <dd>
            {asset.approvedAt
              ? `${who(asset.approvedById)} · ${date(asset.approvedAt)}`
              : t("review.firstReview")}
          </dd>
          {asset.reviewStatus === "RETURNED" && (
            <>
              <dt className="text-gray-600">{t("review.returnedBy")}</dt>
              <dd>
                {who(asset.returnedById)} · {date(asset.returnedAt)}
              </dd>
              <dt className="text-gray-600">{t("review.returnReason")}</dt>
              <dd dir="auto" data-testid="return-reason-shown">
                {asset.returnReason}
              </dd>
            </>
          )}
        </dl>
      </div>

      <div className={card} data-testid="changes">
        <h2 className="mb-2 font-semibold">
          {asset.approvedAt ? t("review.changesSince") : t("review.changesAll")}
        </h2>
        {changes.length === 0 ? (
          <p className="text-sm text-gray-600" data-testid="no-changes">
            {t("review.noChanges")}
          </p>
        ) : (
          <ol className="flex flex-col gap-4">
            {changes.map((c) => (
              <li key={c.id} data-testid="change" data-entity={c.entity} className="border-t pt-2">
                <p className="text-sm text-gray-600">
                  {date(c.at)} · {who(c.userId)} · {what(c.entity, c.entityId)} ·{" "}
                  {t(`review.action.${c.action}`)}
                </p>
                <table className="mt-1 w-full text-sm">
                  <thead>
                    <tr className="text-gray-600">
                      <th className="p-1 text-start">{t("review.field")}</th>
                      {c.action !== "CREATE" && (
                        <th className="p-1 text-start">{t("review.before")}</th>
                      )}
                      <th className="p-1 text-start">{t("review.after")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.fields.map((f) => (
                      <tr
                        key={f.field}
                        className="border-t"
                        data-testid="change-field"
                        data-field={f.field}
                      >
                        <td className="p-1">{fieldLabel(t, c.entity, f.field)}</td>
                        {c.action !== "CREATE" && (
                          <td className="p-1" dir="auto" data-testid="before">
                            {fieldValue(t, names, c.entity, f.field, f.before)}
                          </td>
                        )}
                        <td className="p-1" dir="auto" data-testid="after">
                          {fieldValue(t, names, c.entity, f.field, f.after)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </li>
            ))}
          </ol>
        )}
      </div>

      {mayAct && (
        <>
          {ownChanges && (
            <p
              data-testid="needs-other-approver"
              className="rounded border border-amber-200 bg-amber-50 p-3 text-amber-900"
            >
              {t("form.errors.needsOtherApprover")}
            </p>
          )}
          <ReviewActions assetId={asset.id} seenChangeId={lastChangeId} canApprove={!ownChanges} />
        </>
      )}
    </section>
  );
}
