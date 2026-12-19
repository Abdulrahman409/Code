import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AccessDenied } from "@/components/access-denied";
import { ChangeList } from "@/components/review/change-list";
import { pageAccess } from "@/lib/authz/guard";
import { holderNames } from "@/lib/db/scoped";
import { entityLabeller, namesFor } from "@/lib/review/names";
import { assetHistory, HISTORY_LIMIT } from "@/lib/review/service";

/**
 * Everything that happened to an asset, newest first, from the audit log:
 * data changes, review steps, units, leases, collections and attachments.
 * Anyone who can read the asset can read its history; personal fields are
 * masked in the log itself.
 */
export default async function AssetHistoryPage({ params }: PageProps<"/assets/[id]/history">) {
  const { id } = await params;
  const { allowed, db, user } = await pageAccess("asset:read", "asset-history");
  if (!allowed) return <AccessDenied />;
  const asset = await db.asset.findFirst({ where: { id }, select: { id: true, code: true } });
  if (!asset) return <AccessDenied />;

  const t = await getTranslations();
  const locale = await getLocale();
  const { entries, truncated } = await assetHistory(db, asset.id);
  // Current holders' names: a co-owner may not read the other owners' records.
  const names = await namesFor(db, locale, entries, [], await holderNames(user, [asset.id]));
  const what = await entityLabeller(db, asset.id, t);

  return (
    <section data-testid="page-asset-history" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="page-title">
          {t("history.title")} · <span dir="ltr">{asset.code}</span>
        </h1>
        <Link href={`/assets/${asset.id}`} className="link">
          {t("review.openAsset")}
        </Link>
      </div>
      <p className="text-sm text-gray-600">{t("history.note")}</p>
      <div className="card p-5">
        {entries.length === 0 ? (
          <p className="text-sm text-gray-600">{t("history.empty")}</p>
        ) : (
          <ChangeList entries={entries} t={t} names={names} what={what} />
        )}
        {truncated && (
          <p className="mt-4 text-sm text-gray-600" data-testid="history-truncated">
            {t("history.truncated", { count: HISTORY_LIMIT })}
          </p>
        )}
      </div>
    </section>
  );
}
