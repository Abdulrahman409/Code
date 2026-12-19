import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { SuggestionPanel } from "@/components/ai-reading/suggestion-panel";
import { AccessDenied } from "@/components/access-denied";
import { ReviewActions } from "@/components/review/review-actions";
import { deedSuggestions, readingsToMark } from "@/lib/ai-reading/queries";
import { can } from "@/lib/authz/permissions";
import { pageAccess } from "@/lib/authz/guard";
import { entityLabeller, namesFor } from "@/lib/review/names";
import { ChangeList } from "@/components/review/change-list";
import { EntryDocuments } from "@/components/review/entry-documents";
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
  const deeds = await deedSuggestions(db, asset.id);
  const toMark = await readingsToMark(db, asset.id);
  // Files from the entries waiting for review (phone intake), newest first.
  const openEntries = await db.submission.findMany({
    where: { assetId: asset.id, status: "PENDING" },
    select: { id: true },
  });
  const documents = await db.attachment.findMany({
    where: { submissionId: { in: openEntries.map((s) => s.id) }, kind: { in: ["DEED", "LEASE"] } },
    select: { id: true, kind: true, fileName: true, mimeType: true },
    orderBy: [{ uploadedAt: "desc" }, { kind: "asc" }],
  });
  const current = {
    deedNumber: asset.deedNumber ?? "",
    district: asset.district ?? "",
    areaSqm: asset.areaSqm?.toString() ?? "",
  };

  const names = await namesFor(db, locale, changes, [
    asset.submittedById,
    asset.approvedById,
    asset.returnedById,
  ]);
  const what = await entityLabeller(db, asset.id, t);
  const who = (id: string | null) => (id ? (names.users.get(id) ?? "—") : "—");
  const date = (d: Date | null) => (d === null ? "—" : names.dateTime(d));

  const pending = asset.reviewStatus === "PENDING";
  const mayAct = pending && can(user.role, "review:act");
  // Someone else must approve a portfolio manager's own changes (decided 15 December 2026).
  const ownChanges = user.role === "PORTFOLIO_MANAGER" && changedBy.has(user.userId);
  const card = "card panel";

  return (
    <section data-testid="page-review-asset" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="page-title">
          {t("review.assetTitle")} · <span dir="ltr">{asset.code}</span>
          {asset.name && <> · {asset.name}</>}
        </h1>
        <div className="flex gap-4">
          <Link href={`/assets/${asset.id}/history`} className="link">
            {t("history.open")}
          </Link>
          <Link href={`/assets/${asset.id}`} className="link">
            {t("review.openAsset")}
          </Link>
        </div>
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

      <EntryDocuments documents={documents} />

      {/* Those who can approve see the values in the approve form, with marks. */}
      {(!mayAct || ownChanges) && <SuggestionPanel readings={deeds} current={current} />}

      <div className={card} data-testid="changes">
        <h2 className="panel-title">
          {asset.approvedAt ? t("review.changesSince") : t("review.changesAll")}
        </h2>
        {changes.length === 0 ? (
          <p className="text-sm text-gray-600" data-testid="no-changes">
            {t("review.noChanges")}
          </p>
        ) : (
          <ChangeList entries={changes} t={t} names={names} what={what} />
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
          <ReviewActions
            assetId={asset.id}
            seenChangeId={lastChangeId}
            canApprove={!ownChanges}
            markReadings={toMark}
            current={current}
          />
        </>
      )}
    </section>
  );
}
