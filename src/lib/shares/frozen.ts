import { splitHalalas, type Holder } from "./rules";

/**
 * Past months by share (co-owned properties step 3, decided 19 December 2026).
 *
 * A frozen month keeps the deed's shares as they stood when it was frozen:
 * the total and the holders, already in the order leftover halalas go to
 * them, so the split never changes afterwards (not even when an owner is
 * renamed). An owner account sees its share of each property it held that
 * month; a property it did not own or hold a share of that month is left out.
 * Every other role sees the months whole.
 */

export type FrozenShares = { total: number; holders: { ownerId: string; parts: number }[] };

/** The holders as stored: leftover order, no names. */
export function storedHolders(ordered: Holder[]): FrozenShares["holders"] {
  return ordered.map((h) => ({ ownerId: h.ownerId, parts: h.parts }));
}

/** Reads the stored columns back; anything malformed counts as not co-owned. */
export function readFrozenShares(total: number | null, holders: unknown): FrozenShares | null {
  if (total === null || !Array.isArray(holders) || holders.length < 2) return null;
  const list = holders.filter(
    (h): h is { ownerId: string; parts: number } =>
      typeof h === "object" &&
      h !== null &&
      typeof (h as { ownerId?: unknown }).ownerId === "string" &&
      Number.isInteger((h as { parts?: unknown }).parts),
  );
  if (list.length !== holders.length) return null;
  if (list.reduce((sum, h) => sum + h.parts, 0) !== total) return null;
  return { total, holders: list };
}

/** The money figures of a frozen month that belong to the holders, in halalas. */
export const SPLIT_FIELDS = [
  "rentDue",
  "rentCollected",
  "arrearsUpTo90",
  "arrearsUpTo365",
  "arrearsOver365",
  "whiteLandFee",
  "vacantFee",
  "incomeInMonth",
  "expensesInMonth",
  "netIncome12",
  "marketValue",
  "purchasePrice",
] as const;

type SplitField = (typeof SPLIT_FIELDS)[number];
type Splittable = {
  [K in SplitField]: K extends "marketValue" | "purchasePrice" ? number | null : number;
};

/** One holder's part of an amount, splitting in the stored order. */
export function frozenPart(amount: number, shares: FrozenShares, ownerId: string): number {
  // The stored order is the leftover order: a rank as the name keeps it.
  const holders: Holder[] = shares.holders.map((h, i) => ({
    ownerId: h.ownerId,
    parts: h.parts,
    name: String(i).padStart(4, "0"),
  }));
  return splitHalalas(amount, holders, shares.total).get(ownerId) ?? 0;
}

/** A frozen row's money as one holder's share. */
export function splitFrozen<R extends Splittable>(
  row: R,
  shares: FrozenShares,
  ownerId: string,
): R {
  const out = { ...row };
  for (const k of SPLIT_FIELDS) {
    const v = row[k];
    (out as Record<string, number | null>)[k] = v === null ? null : frozenPart(v, shares, ownerId);
  }
  return out;
}

/**
 * The rows an owner account sees, each as its share: whole for its own
 * properties that were not co-owned that month, split for those it held a
 * share of, and left out otherwise. With no viewer, the rows stay whole.
 */
export function forViewer<R extends Splittable & { ownerId: string; shares: FrozenShares | null }>(
  rows: R[],
  viewer: string | null,
): (R & { share: { parts: number; total: number } | null })[] {
  if (viewer === null) return rows.map((r) => ({ ...r, share: null }));
  const out: (R & { share: { parts: number; total: number } | null })[] = [];
  for (const r of rows) {
    if (r.shares) {
      const own = r.shares.holders.find((h) => h.ownerId === viewer);
      if (own)
        out.push({
          ...splitFrozen(r, r.shares, viewer),
          share: { parts: own.parts, total: r.shares.total },
        });
    } else if (r.ownerId === viewer) {
      out.push({ ...r, share: null });
    }
  }
  return out;
}
