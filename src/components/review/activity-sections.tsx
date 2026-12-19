import { getLocale, getTranslations } from "next-intl/server";
import type { ScopedDb } from "@/lib/db/scoped";
import { assetActivity, recordLabeller } from "@/lib/review/activity";
import { entityLabeller, namesFor } from "@/lib/review/names";
import type { ChangeEntry } from "@/lib/review/service";
import { ActivityLog } from "./activity-log";

/** The asset page's log, with a link to the full history page. */
export async function AssetActivity({
  db,
  assetId,
  holders,
}: {
  db: ScopedDb;
  assetId: string;
  /** The property's holders' names, from holderNames. */
  holders?: Map<string, string>;
}) {
  const t = await getTranslations();
  const locale = await getLocale();
  const { entries, truncated } = await assetActivity(db, assetId);
  const [names, what] = await Promise.all([
    namesFor(db, locale, entries, [], holders),
    entityLabeller(db, assetId, t),
  ]);
  return (
    <ActivityLog
      entries={entries}
      truncated={truncated}
      names={names}
      what={what}
      moreHref={`/assets/${assetId}/history`}
    />
  );
}

/** A lease, maintenance request, compliance document or case log. */
export async function RecordActivity({
  db,
  activity,
  testId,
  inline,
  open,
}: {
  db: ScopedDb;
  /** One of the loaders in src/lib/review/activity.ts, not yet awaited. */
  activity: Promise<{ entries: ChangeEntry[]; truncated: boolean }>;
  testId?: string;
  inline?: boolean;
  open?: boolean;
}) {
  const t = await getTranslations();
  const locale = await getLocale();
  const { entries, truncated } = await activity;
  const names = await namesFor(db, locale, entries);
  return (
    <ActivityLog
      entries={entries}
      truncated={truncated}
      names={names}
      what={recordLabeller(t)}
      testId={testId}
      inline={inline}
      open={open}
    />
  );
}
