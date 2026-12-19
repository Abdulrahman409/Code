import { forViewer, type FrozenShares } from "@/lib/shares/frozen";
import type { AssetMonthFigures } from "@/lib/snapshots/service";
import { declines, WINDOW, type Decline, type PropertyMonth, type Thresholds } from "./decline";

/**
 * Comparing properties (after-pilot item 6, decided 19 December 2026). Each
 * property's latest frozen month against the median of the properties of the
 * same type, and the decline alerts. Pure, so it can be checked by hand in
 * tests/unit/compare.test.ts.
 *
 * - The median is taken over the properties the viewer sees: the whole
 *   company for staff, an owner's own properties for an owner account.
 * - Rates (collection, occupancy, yield) do not depend on a share, so they
 *   are read from the whole figures. Money (arrears, net income) is the
 *   viewer's share on a co-owned property.
 * - Whether an alert fires is decided on the whole property's figures. A
 *   co-owner sees the amounts as their share: the latest month's own split,
 *   and the average times their parts over the total.
 */

export type Row = AssetMonthFigures & { shares: FrozenShares | null };

export type Figures = {
  collectionRate: number | null;
  occupancy: number | null;
  /** Halalas, all bands. */
  arrears: number;
  /** Halalas, the twelve months to the month end. */
  netIncome12: number;
  /** Net income over twelve months as a percent of market value; null with no value. */
  yieldOnValue: number | null;
};

export type FigureKey = keyof Figures;
export const FIGURES: FigureKey[] = [
  "collectionRate",
  "occupancy",
  "arrears",
  "netIncome12",
  "yieldOnValue",
];

/** Higher is better for every figure except arrears. */
export const LOWER_IS_BETTER: ReadonlySet<FigureKey> = new Set(["arrears"]);

export type Share = { parts: number; total: number } | null;

export type ComparedProperty = {
  assetId: string;
  assetType: string;
  ownerId: string;
  share: Share;
  figures: Figures;
};

export type TypeGroup = {
  type: string;
  median: Figures;
  properties: ComparedProperty[];
};

export type DeclineAlert = Decline & { assetId: string; assetType: string; share: Share };

const rate = (part: number, whole: number) => (whole === 0 ? null : (part / whole) * 100);
const arrearsOf = (r: AssetMonthFigures) => r.arrearsUpTo90 + r.arrearsUpTo365 + r.arrearsOver365;

/** The middle value, or the mean of the two middle ones; null when there is none. */
export function median(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

function figuresOf(whole: Row, shown: AssetMonthFigures): Figures {
  return {
    collectionRate: rate(whole.rentCollected, whole.rentDue),
    occupancy: rate(whole.letUnitCount, whole.unitCount),
    arrears: arrearsOf(shown),
    netIncome12: shown.netIncome12,
    yieldOnValue:
      whole.marketValue !== null && whole.marketValue > 0
        ? (whole.netIncome12 / whole.marketValue) * 100
        : null,
  };
}

const monthOf = (r: Row): PropertyMonth => ({
  rentDue: r.rentDue,
  rentCollected: r.rentCollected,
  unitCount: r.unitCount,
  letUnitCount: r.letUnitCount,
  arrears: arrearsOf(r),
  netIncome12: r.netIncome12,
});

/**
 * `latest`: the latest frozen month's whole rows. `before`: the whole rows of
 * each of the three calendar months before it, oldest first (a month not
 * frozen is an empty list). `viewer`: an owner account's owner id, or null.
 */
export function compareProperties(
  latest: Row[],
  before: Row[][],
  thresholds: Thresholds,
  viewer: string | null,
) {
  const shown = forViewer(latest, viewer);
  const wholeById = new Map(latest.map((r) => [r.assetId, r]));
  const properties: ComparedProperty[] = shown.map((s) => ({
    assetId: s.assetId,
    assetType: s.assetType,
    ownerId: s.ownerId,
    share: s.share,
    figures: figuresOf(wholeById.get(s.assetId)!, s),
  }));

  const groups: TypeGroup[] = [];
  for (const type of [...new Set(properties.map((p) => p.assetType))]) {
    const members = properties.filter((p) => p.assetType === type);
    const m = (k: FigureKey) => median(members.map((p) => p.figures[k]));
    groups.push({
      type,
      median: {
        collectionRate: m("collectionRate"),
        occupancy: m("occupancy"),
        arrears: Math.round(m("arrears") ?? 0),
        netIncome12: Math.round(m("netIncome12") ?? 0),
        yieldOnValue: m("yieldOnValue"),
      },
      properties: members,
    });
  }

  const window = before.slice(-WINDOW).map((rows) => new Map(rows.map((r) => [r.assetId, r])));
  const alerts: DeclineAlert[] = [];
  for (const p of properties) {
    const whole = wholeById.get(p.assetId)!;
    const history = window.map((m) => m.get(p.assetId));
    if (history.length < WINDOW || history.some((r) => !r)) continue;
    for (const d of declines(
      monthOf(whole),
      history.map((r) => monthOf(r!)),
      thresholds,
    )) {
      const money = d.figure === "arrears" || d.figure === "netIncome12";
      alerts.push({
        ...d,
        latest: money ? p.figures[d.figure as "arrears" | "netIncome12"] : d.latest,
        average:
          money && p.share ? Math.round((d.average * p.share.parts) / p.share.total) : d.average,
        assetId: p.assetId,
        assetType: p.assetType,
        share: p.share,
      });
    }
  }
  return { groups, alerts };
}

/** True when a property's figure is worse than its type's median. */
export function worseThanMedian(key: FigureKey, value: number | null, mid: number | null) {
  if (value === null || mid === null) return false;
  return LOWER_IS_BETTER.has(key) ? value > mid : value < mid;
}
