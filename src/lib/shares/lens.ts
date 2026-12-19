import type { UserContext } from "@/lib/authz/types";
import { getScopedDb, holderNames } from "@/lib/db/scoped";
import { splitHalalas, type Holder } from "./rules";

/**
 * Money by share (co-owned properties step 2, decided 19 December 2026).
 *
 * An owner account's dashboards and reports count only its own share of the
 * money of a co-owned property; the property itself is still shown whole.
 * Every other role sees the company's figures whole. Reports take a lens and
 * pass each property's amounts through it; WHOLE changes nothing.
 */
export type ShareLens = {
  /** The viewer's part of an amount on this property, in halalas. */
  part(assetId: string, halalas: number): number;
  /** The viewer's parts of the deed, or null when the amount is not split. */
  share(assetId: string): { parts: number; total: number } | null;
  /**
   * A holder's name. An owner account reads only its own owner record, so a
   * co-owned property's lead owner is named from here.
   */
  name(ownerId: string): string | undefined;
};

export const WHOLE: ShareLens = {
  part: (_assetId, halalas) => halalas,
  share: () => null,
  name: () => undefined,
};

/** Splits by share for one holder. Exported for tests. */
export function lensFor(
  ownerId: string,
  properties: Map<string, { total: number; holders: Holder[] }>,
  names: Map<string, string> = new Map(),
): ShareLens {
  const mine = (assetId: string) => {
    const p = properties.get(assetId);
    if (!p) return null;
    const own = p.holders.find((h) => h.ownerId === ownerId);
    return own ? { p, own } : null;
  };
  return {
    part(assetId, halalas) {
      const m = mine(assetId);
      if (!m || halalas === 0) return halalas;
      return splitHalalas(halalas, m.p.holders, m.p.total).get(ownerId) ?? 0;
    },
    share(assetId) {
      const m = mine(assetId);
      return m ? { parts: m.own.parts, total: m.p.total } : null;
    },
    name: (id) => names.get(id),
  };
}

/**
 * Who reads the frozen months (trends and the overview's past months): an
 * owner account sees each property as its share of that month, anyone else
 * sees the months whole (null).
 */
export function trendViewer(user: UserContext, lens: ShareLens) {
  return user.role === "OWNER" && user.ownerId ? { ownerId: user.ownerId, name: lens.name } : null;
}

/** The lens for the signed-in user: by share for an owner account, whole otherwise. */
export async function shareLens(user: UserContext): Promise<ShareLens> {
  if (user.role !== "OWNER" || !user.ownerId) return WHOLE;
  const db = getScopedDb(user);
  const shares = await db.assetShare.findMany({
    select: { assetId: true, ownerId: true, parts: true },
  });
  if (shares.length === 0) return WHOLE;
  const assetIds = [...new Set(shares.map((s) => s.assetId))];
  const [assets, names] = await Promise.all([
    db.asset.findMany({
      where: { id: { in: assetIds }, shareTotal: { not: null } },
      select: { id: true, shareTotal: true },
    }),
    holderNames(user, assetIds),
  ]);
  const properties = new Map<string, { total: number; holders: Holder[] }>();
  for (const a of assets) {
    properties.set(a.id, {
      total: a.shareTotal!,
      holders: shares
        .filter((s) => s.assetId === a.id)
        .map((s) => ({ ownerId: s.ownerId, parts: s.parts, name: names.get(s.ownerId) ?? "" })),
    });
  }
  return lensFor(user.ownerId, properties, names);
}
