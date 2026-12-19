import type { ScopedDb } from "@/lib/db/scoped";
import { addMonths, fromDbDate } from "@/lib/leases/dates";
import { monthEnd } from "@/lib/snapshots/months";
import { frozenRows, type TrendViewer } from "@/lib/snapshots/queries";
import { WINDOW } from "./decline";
import { compareProperties } from "./report";
import { declineThresholdHistory, thresholdNumbers, thresholdsInForce } from "./thresholds";

/**
 * The comparison page and its Excel file (after-pilot item 6). Reads the
 * latest frozen month and the three calendar months before it through the
 * user's scoped client, so an owner sees only their own properties. The
 * thresholds are those in force on the latest month's last day.
 */

export async function compareReport(db: ScopedDb, viewer: TrendViewer = null) {
  const snapshot = await db.snapshotMonth.findFirst({
    orderBy: { month: "desc" },
    select: { month: true },
  });
  if (!snapshot) return null;
  const month = fromDbDate(snapshot.month);
  // Oldest first: three months back, two, one.
  const earlier = Array.from({ length: WINDOW }, (_, i) => addMonths(month, i - WINDOW));
  const [rows, history] = await Promise.all([
    frozenRows(db, [month, ...earlier]),
    declineThresholdHistory(db),
  ]);
  const inForce = thresholdsInForce(history, monthEnd(month));
  const { groups, alerts } = compareProperties(
    rows.filter((r) => r.month === month),
    earlier.map((m) => rows.filter((r) => r.month === m)),
    thresholdNumbers(inForce),
    viewer?.ownerId ?? null,
  );

  const ids = [...new Set(groups.flatMap((g) => g.properties.map((p) => p.assetId)))];
  const ownerIds = [...new Set(groups.flatMap((g) => g.properties.map((p) => p.ownerId)))];
  const [assets, owners] = await Promise.all([
    db.asset.findMany({ where: { id: { in: ids } }, select: { id: true, code: true } }),
    db.owner.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true } }),
  ]);
  const code = new Map(assets.map((a) => [a.id, a.code]));
  const ownerName = new Map(owners.map((o) => [o.id, o.name]));
  const named = <P extends { assetId: string }>(p: P) => ({
    ...p,
    code: code.get(p.assetId) ?? "",
  });
  const byCode = (a: { code: string }, b: { code: string }) => a.code.localeCompare(b.code);

  return {
    month,
    thresholds: inForce,
    groups: groups.map((g) => ({
      ...g,
      properties: g.properties
        .map((p) => ({
          ...named(p),
          ownerName: ownerName.get(p.ownerId) ?? viewer?.name(p.ownerId) ?? "",
        }))
        .sort(byCode),
    })),
    alerts: alerts.map(named).sort(byCode),
    byShare: groups.some((g) => g.properties.some((p) => p.share !== null)),
  };
}

export type CompareReport = NonNullable<Awaited<ReturnType<typeof compareReport>>>;
