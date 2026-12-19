import type { Prisma } from "@/generated/prisma/client";
import { AccessDeniedError, InputError, type UserContext } from "@/lib/authz/types";
import type { ScopedDb } from "@/lib/db/scoped";
import { assertMayEdit, statusAfterChange } from "@/lib/review/status";
import { parseShares, type ShareRow, type Shares } from "./rules";

/**
 * Reading and saving a property's co-owners. See ./rules.ts for the rules.
 * Every write goes through the scoped client, so it is in the audit log and
 * limited to properties and owners the user can see.
 */

/** Largest share first, then by owner id so the order never jumps. */
function ordered(rows: ShareRow[]): ShareRow[] {
  return [...rows].sort((a, b) => b.parts - a.parts || a.ownerId.localeCompare(b.ownerId));
}

/** The property's shares, or null when the lead owner holds all of it. */
export async function assetShares(db: ScopedDb, assetId: string): Promise<Shares | null> {
  const asset = await db.asset.findFirst({ where: { id: assetId }, select: { shareTotal: true } });
  if (!asset?.shareTotal) return null;
  const rows = await db.assetShare.findMany({
    where: { assetId },
    select: { ownerId: true, parts: true },
  });
  return rows.length > 0 ? { total: asset.shareTotal, rows: ordered(rows) } : null;
}

function same(a: Shares | null, b: Shares | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.total !== b.total || a.rows.length !== b.rows.length) return false;
  const parts = new Map(a.rows.map((r) => [r.ownerId, r.parts]));
  return b.rows.every((r) => parts.get(r.ownerId) === r.parts);
}

/**
 * Replaces the property's shares with what the form sent. An unchanged form
 * changes nothing; any change sends the property back to review like every
 * other edit (src/lib/review/status.ts).
 */
export async function saveShares(
  db: ScopedDb,
  user: UserContext,
  assetId: string,
  values: Record<string, string | undefined>,
) {
  const asset = await db.asset.findFirst({
    where: { id: assetId },
    select: { id: true, ownerId: true, reviewStatus: true },
  });
  // Outside the user's scope (or another company's): refused and logged.
  if (!asset) throw new AccessDeniedError("Asset not found or not permitted");
  assertMayEdit(user, asset.reviewStatus);

  const next = parseShares(values, asset.ownerId);
  if (next) {
    // Checked before anything is removed, so a bad owner cannot leave the
    // property half saved. The scoped client checks them again on create.
    const ids = next.rows.map((r) => r.ownerId);
    const found = await db.owner.findMany({ where: { id: { in: ids } }, select: { id: true } });
    const known = new Set(found.map((o) => o.id));
    const fields: Record<string, string> = {};
    for (const [key, value] of Object.entries(values)) {
      const i = /^owner_(\d+)$/.exec(key)?.[1];
      if (i !== undefined && value && !known.has(value.trim())) fields[key] = "notFound";
    }
    if (Object.keys(fields).length > 0) throw new InputError(fields);
  }

  if (same(await assetShares(db, asset.id), next)) return asset.id;

  await db.assetShare.deleteMany({ where: { assetId: asset.id } });
  if (next) {
    await db.assetShare.createMany({
      data: next.rows.map(
        (r) =>
          ({
            assetId: asset.id,
            ownerId: r.ownerId,
            parts: r.parts,
          }) as Prisma.AssetShareCreateManyInput,
      ),
    });
  }
  await db.asset.update({
    where: { id: asset.id },
    data: { shareTotal: next?.total ?? null, ...statusAfterChange(user, asset.reviewStatus) },
  });
  return asset.id;
}
