import type { ScopedDb } from "@/lib/db/scoped";
import { isCity } from "@/lib/cities/list";
import { fromDbDate, toDbDate, type DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { ASSET_TYPES, type AssetTypeName } from "@/lib/register/constants";
import { forViewer, readFrozenShares, splitFrozen, type FrozenShares } from "@/lib/shares/frozen";
import { monthEnd } from "./months";
import { monthFigures, type AssetMonthFigures } from "./service";
import { changedProperties, sumMonth, type MonthTotals } from "./trends";

/**
 * Reads for the trends page (after-pilot item 10). Everything goes through
 * the user's scoped client, so an owner sees only their own properties and
 * nobody sees another company's months.
 *
 * An owner account sees its share of each co-owned property, by the shares
 * frozen with the month (co-owned properties step 3); `viewer` carries its
 * owner id and the holders' names. Staff pass null and see the months whole.
 * "Changed since frozen" always compares whole figures.
 */

export type TrendViewer = {
  ownerId: string;
  /** A holder's name: an owner account reads only its own owner record. */
  name(ownerId: string): string | undefined;
} | null;

/** Months shown on the trends page and the overview chart. */
export const TREND_MONTHS = 12;

export type TrendFilters = {
  city: string | null;
  district: string | null;
  ownerId: string | null;
  type: AssetTypeName | null;
  agentId: string | null;
};

type Params = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() ? s.trim().slice(0, 200) : null;
};

/** Filters from the address. Unknown property types are ignored. */
export function readFilters(params: Params): TrendFilters {
  const type = one(params.type);
  const city = one(params.city);
  return {
    city: city && isCity(city) ? city : null,
    district: one(params.district),
    ownerId: one(params.owner),
    type:
      type && (ASSET_TYPES as readonly string[]).includes(type) ? (type as AssetTypeName) : null,
    agentId: one(params.agent),
  };
}

/** The filters as an address query, to carry them to the month and property pages. */
export function filterQuery(f: TrendFilters): string {
  const q = new URLSearchParams();
  if (f.city) q.set("city", f.city);
  if (f.district) q.set("district", f.district);
  if (f.ownerId) q.set("owner", f.ownerId);
  if (f.type) q.set("type", f.type);
  if (f.agentId) q.set("agent", f.agentId);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** "2026-11" for the month that starts on 2026-11-01; null for anything else. */
export function parseMonth(text: string): DateText | null {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(text) ? `${text}-01` : null;
}

export type FrozenRow = AssetMonthFigures & { month: DateText; shares: FrozenShares | null };

const ROW_SELECT = {
  month: true,
  assetId: true,
  assetType: true,
  city: true,
  district: true,
  ownerId: true,
  agentId: true,
  rentDue: true,
  rentCollected: true,
  unitCount: true,
  letUnitCount: true,
  arrearsUpTo90: true,
  arrearsUpTo365: true,
  arrearsOver365: true,
  whiteLandFee: true,
  vacantFee: true,
  incomeInMonth: true,
  expensesInMonth: true,
  netIncome12: true,
  marketValue: true,
  purchasePrice: true,
  shareTotal: true,
  shareHolders: true,
} as const;

type Decimalish = { toString(): string };
const h = (v: Decimalish) => toHalalas(v);
const hn = (v: Decimalish | null) => (v === null ? null : toHalalas(v));

export async function frozenRows(db: ScopedDb, months: DateText[]): Promise<FrozenRow[]> {
  if (!months.length) return [];
  const rows = await db.assetMonth.findMany({
    where: { month: { in: months.map(toDbDate) } },
    select: ROW_SELECT,
  });
  return rows.map((r) => ({
    month: fromDbDate(r.month),
    assetId: r.assetId,
    assetType: r.assetType,
    city: r.city,
    district: r.district,
    ownerId: r.ownerId,
    agentId: r.agentId,
    rentDue: h(r.rentDue),
    rentCollected: h(r.rentCollected),
    unitCount: r.unitCount,
    letUnitCount: r.letUnitCount,
    arrearsUpTo90: h(r.arrearsUpTo90),
    arrearsUpTo365: h(r.arrearsUpTo365),
    arrearsOver365: h(r.arrearsOver365),
    whiteLandFee: h(r.whiteLandFee),
    vacantFee: h(r.vacantFee),
    incomeInMonth: h(r.incomeInMonth),
    expensesInMonth: h(r.expensesInMonth),
    netIncome12: h(r.netIncome12),
    marketValue: hn(r.marketValue),
    purchasePrice: hn(r.purchasePrice),
    shares: readFrozenShares(r.shareTotal, r.shareHolders),
  }));
}

/** Whole rows restricted to the properties a viewer sees, for comparing with today. */
function sameProperties<R extends { assetId: string }>(rows: R[], shown: { assetId: string }[]) {
  const ids = new Set(shown.map((r) => r.assetId));
  return rows.filter((r) => ids.has(r.assetId));
}

function matches(f: TrendFilters) {
  return (r: FrozenRow) =>
    (!f.city || r.city === f.city) &&
    (!f.district || r.district === f.district) &&
    (!f.ownerId || r.ownerId === f.ownerId) &&
    (!f.type || r.assetType === f.type) &&
    (!f.agentId || r.agentId === f.agentId);
}

/** Frozen months, oldest first: the latest `TREND_MONTHS`. */
async function latestMonths(db: ScopedDb) {
  const months = await db.snapshotMonth.findMany({
    orderBy: { month: "desc" },
    take: TREND_MONTHS,
    select: { month: true, rebuilt: true, frozenAt: true },
  });
  return months.reverse().map((m) => ({
    month: fromDbDate(m.month),
    rebuilt: m.rebuilt,
    frozenAt: m.frozenAt,
  }));
}

export type FilterOption = { value: string; label: string };

/** Filter choices, from the properties the user can see in the shown months. */
async function filterOptions(db: ScopedDb, rows: FrozenRow[]) {
  const distinct = (values: (string | null)[]) =>
    [...new Set(values.filter((v): v is string => Boolean(v)))].sort();
  const ownerIds = distinct(rows.map((r) => r.ownerId));
  const agentIds = distinct(rows.map((r) => r.agentId));
  const [owners, agents] = await Promise.all([
    ownerIds.length
      ? db.owner.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true } })
      : [],
    agentIds.length
      ? db.agent.findMany({ where: { id: { in: agentIds } }, select: { id: true, name: true } })
      : [],
  ]);
  const byName = (a: FilterOption, b: FilterOption) => a.label.localeCompare(b.label, "ar");
  return {
    // City ids; the page shows each in its language.
    cities: distinct(rows.map((r) => r.city)).map((c) => ({ value: c, label: c })),
    districts: distinct(rows.map((r) => r.district)).map((d) => ({ value: d, label: d })),
    owners: owners.map((o) => ({ value: o.id, label: o.name })).sort(byName),
    types: ASSET_TYPES.filter((t) => rows.some((r) => r.assetType === t)).map((t) => ({
      value: t,
      label: t,
    })),
    agents: agents.map((a) => ({ value: a.id, label: a.name })).sort(byName),
  };
}

export type TrendMonth = {
  month: DateText;
  rebuilt: boolean;
  totals: MonthTotals;
  /** Properties whose figures today's records would give differently. */
  changed: number;
};

/**
 * The trends page: the latest frozen months, summed for the filtered
 * properties, each with a count of properties corrected since it was frozen.
 */
export async function trendsReport(
  db: ScopedDb,
  filters: TrendFilters,
  viewer: TrendViewer = null,
) {
  const months = await latestMonths(db);
  const all = await frozenRows(
    db,
    months.map((m) => m.month),
  );
  const rows = all.filter(matches(filters));
  const now = await Promise.all(months.map((m) => monthFigures(db, m.month)));
  const result: TrendMonth[] = months.map((m, i) => {
    const frozen = rows.filter((r) => r.month === m.month);
    const shown = forViewer(frozen, viewer?.ownerId ?? null);
    return {
      month: m.month,
      rebuilt: m.rebuilt,
      totals: sumMonth(shown),
      changed: changedProperties(sameProperties(frozen, shown), now[i]).size,
    };
  });
  return {
    months: result,
    options: await filterOptions(db, forViewer(all, viewer?.ownerId ?? null)),
    /** True when some property is shown as the viewer's share. */
    byShare: forViewer(rows, viewer?.ownerId ?? null).some((r) => r.share !== null),
  };
}

/** Frozen rent due and collected per month, for the overview chart. */
export async function frozenCollection(
  db: ScopedDb,
  months: DateText[],
  viewer: TrendViewer = null,
) {
  const rows = forViewer(await frozenRows(db, months), viewer?.ownerId ?? null);
  const frozen = await db.snapshotMonth.findMany({
    where: { month: { in: months.map(toDbDate) } },
    select: { month: true },
  });
  const out = new Map<DateText, { due: number; collected: number }>();
  for (const m of frozen) out.set(fromDbDate(m.month), { due: 0, collected: 0 });
  for (const r of rows) {
    const t = out.get(r.month);
    if (!t) continue;
    t.due += r.rentDue;
    t.collected += r.rentCollected;
  }
  return out;
}

export type MonthProperty = FrozenRow & {
  share: { parts: number; total: number } | null;
  code: string;
  ownerName: string;
  changed: boolean;
};

/** One frozen month, property by property, for the filtered properties. */
export async function trendMonthReport(
  db: ScopedDb,
  month: DateText,
  filters: TrendFilters,
  viewer: TrendViewer = null,
) {
  const snapshot = await db.snapshotMonth.findFirst({
    where: { month: toDbDate(month) },
    select: { rebuilt: true, frozenAt: true },
  });
  if (!snapshot) return null;
  const whole = (await frozenRows(db, [month])).filter(matches(filters));
  const rows = forViewer(whole, viewer?.ownerId ?? null);
  const [now, assets, owners] = await Promise.all([
    monthFigures(db, month),
    db.asset.findMany({
      where: { id: { in: rows.map((r) => r.assetId) } },
      select: { id: true, code: true },
    }),
    db.owner.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.ownerId))] } },
      select: { id: true, name: true },
    }),
  ]);
  const changed = changedProperties(sameProperties(whole, rows), now);
  const code = new Map(assets.map((a) => [a.id, a.code]));
  const owner = new Map(owners.map((o) => [o.id, o.name]));
  const properties: MonthProperty[] = rows
    .map((r) => ({
      ...r,
      code: code.get(r.assetId) ?? "",
      ownerName: owner.get(r.ownerId) ?? viewer?.name(r.ownerId) ?? "",
      changed: changed.has(r.assetId),
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
  return {
    ...snapshot,
    totals: sumMonth(rows),
    properties,
    byShare: rows.some((r) => r.share !== null),
  };
}

export type MonthPayment = {
  id: string;
  unitCode: string;
  dueDate: DateText;
  amountDue: number;
  amountCollected: number;
  collectionDate: DateText | null;
};

/**
 * One property in one frozen month: its frozen figures, the same month from
 * today's records, and the rent payments due or collected in the month as
 * they stand today.
 */
export async function trendPropertyReport(
  db: ScopedDb,
  month: DateText,
  assetId: string,
  viewer: TrendViewer = null,
) {
  const [snapshot, frozen, asset] = await Promise.all([
    db.snapshotMonth.findFirst({
      where: { month: toDbDate(month) },
      select: { rebuilt: true, frozenAt: true },
    }),
    frozenRows(db, [month]).then((rows) => rows.find((r) => r.assetId === assetId) ?? null),
    db.asset.findFirst({ where: { id: assetId }, select: { id: true, code: true, type: true } }),
  ]);
  if (!snapshot || !frozen || !asset) return null;
  const wholeNow = (await monthFigures(db, month)).find((r) => r.assetId === assetId) ?? null;
  // An owner account sees its share, by the month's frozen shares, on both sides.
  const [shown] = forViewer([frozen], viewer?.ownerId ?? null);
  if (!shown) return null;
  const now =
    wholeNow && shown.share && frozen.shares
      ? splitFrozen(wholeNow, frozen.shares, viewer!.ownerId)
      : wholeNow;
  const end = toDbDate(monthEnd(month));
  const units = await db.unit.findMany({ where: { assetId }, select: { id: true, code: true } });
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { id: true, unitId: true },
  });
  const payments = await db.payment.findMany({
    where: {
      leaseId: { in: leases.map((l) => l.id) },
      OR: [
        { dueDate: { gte: toDbDate(month), lte: end } },
        { collectionDate: { gte: toDbDate(month), lte: end } },
      ],
    },
    select: {
      id: true,
      leaseId: true,
      dueDate: true,
      amountDue: true,
      amountCollected: true,
      collectionDate: true,
    },
    orderBy: [{ dueDate: "asc" }],
  });
  const unitCode = new Map(units.map((u) => [u.id, u.code]));
  const leaseUnit = new Map(leases.map((l) => [l.id, unitCode.get(l.unitId) ?? ""]));
  const rows: MonthPayment[] = payments.map((p) => ({
    id: p.id,
    unitCode: leaseUnit.get(p.leaseId) ?? "",
    dueDate: fromDbDate(p.dueDate),
    amountDue: toHalalas(p.amountDue),
    amountCollected: toHalalas(p.amountCollected),
    collectionDate: p.collectionDate ? fromDbDate(p.collectionDate) : null,
  }));
  const changed = wholeNow ? changedProperties([frozen], [wholeNow]).size > 0 : false;
  return { ...snapshot, asset, frozen: shown, now, changed, payments: rows };
}
