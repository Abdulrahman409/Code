import type { ScopedDb } from "@/lib/db/scoped";
import { assetValueHalalas } from "@/lib/dashboard/owner";
import { addDays, addMonths, toDbDate, type DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { WHOLE, type ShareLens } from "@/lib/shares/lens";
import { shortTermNet } from "@/lib/shortterm/money";
import { netIncome, type NetIncomeInput } from "./calc";

/**
 * The net income page's figures for the approved assets the user may see,
 * the same assets as the owner dashboard. Values come from the same
 * function as the dashboard's market value.
 *
 * Through `lens`, an owner account counts its share of a co-owned property:
 * rent, expenses, value and purchase price are each split, and the net and
 * yields are worked out from the split amounts.
 */
export async function netIncomeReport(
  db: ScopedDb,
  today: DateText,
  city: string | null = null,
  lens: ShareLens = WHOLE,
) {
  const from = addMonths(today, -12);
  const [allAssets, awaitingApproval, land, warehouses, buildings, restHouses] = await Promise.all([
    db.asset.findMany({
      where: { reviewStatus: "APPROVED" },
      select: {
        id: true,
        code: true,
        type: true,
        city: true,
        ownerId: true,
        areaSqm: true,
        purchasePrice: true,
      },
      orderBy: { code: "asc" },
    }),
    db.asset.count({ where: { reviewStatus: { not: "APPROVED" }, ...(city ? { city } : {}) } }),
    db.landDetails.findMany({ select: { assetId: true, pricePerSqm: true } }),
    db.warehouseDetails.findMany({ select: { assetId: true, marketValue: true } }),
    db.buildingDetails.findMany({ select: { assetId: true, marketValue: true } }),
    db.restHouseDetails.findMany({ select: { assetId: true, marketValue: true } }),
  ]);
  // City filter (item 13); every city is still offered in the filter.
  const assets = city ? allAssets.filter((a) => a.city === city) : allAssets;
  const ids = assets.map((a) => a.id);
  const text = (v: { toString(): string } | null | undefined) => (v == null ? null : v.toString());
  const price = new Map(land.map((l) => [l.assetId, text(l.pricePerSqm)]));
  const market = new Map(
    [...warehouses, ...buildings, ...restHouses].map((d) => [d.assetId, text(d.marketValue)]),
  );

  const [owners, units, expenses, nightly] = await Promise.all([
    db.owner.findMany({
      where: { id: { in: [...new Set(assets.map((a) => a.ownerId))] } },
      select: { id: true, name: true },
    }),
    db.unit.findMany({ where: { assetId: { in: ids } }, select: { id: true, assetId: true } }),
    db.expense.findMany({
      where: { assetId: { in: ids }, date: { gt: toDbDate(from), lte: toDbDate(today) } },
      select: { assetId: true, amount: true },
    }),
    // The same days as the rent and expenses: after `from`, up to today.
    shortTermNet(db, ids, addDays(from, 1), addDays(today, 1)),
  ]);
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { id: true, unitId: true },
  });
  const payments = await db.payment.findMany({
    where: {
      leaseId: { in: leases.map((l) => l.id) },
      collectionDate: { gt: toDbDate(from), lte: toDbDate(today) },
    },
    select: { leaseId: true, amountCollected: true },
  });
  const unitAsset = new Map(units.map((u) => [u.id, u.assetId]));
  const leaseAsset = new Map(leases.map((l) => [l.id, unitAsset.get(l.unitId)!]));
  const ownerName = new Map(owners.map((o) => [o.id, o.name]));

  const inputs: NetIncomeInput[] = assets.map((a) => {
    const value = assetValueHalalas(
      a.type === "LAND"
        ? { type: "LAND", areaSqm: text(a.areaSqm), pricePerSqm: price.get(a.id) ?? null }
        : { type: a.type, marketValue: market.get(a.id) ?? null },
    );
    return {
      assetId: a.id,
      code: a.code,
      type: a.type,
      ownerName: ownerName.get(a.ownerId) ?? lens.name(a.ownerId) ?? "—",
      share: lens.share(a.id),
      valueHalalas: value === null ? null : lens.part(a.id, value),
      purchaseHalalas:
        a.purchasePrice === null ? null : lens.part(a.id, toHalalas(a.purchasePrice)),
    };
  });
  // Each property's totals are split once, so a share never gathers rounding.
  const perAsset = (items: { assetId: string; halalas: number }[]) => {
    const sums = new Map<string, number>();
    for (const i of items) sums.set(i.assetId, (sums.get(i.assetId) ?? 0) + i.halalas);
    return [...sums].map(([assetId, halalas]) => ({
      assetId,
      halalas: lens.part(assetId, halalas),
    }));
  };
  const result = netIncome(
    inputs,
    perAsset(
      payments.map((p) => ({
        assetId: leaseAsset.get(p.leaseId)!,
        halalas: toHalalas(p.amountCollected),
      })),
    ),
    perAsset(expenses.map((e) => ({ assetId: e.assetId, halalas: toHalalas(e.amount) }))),
    perAsset(nightly),
  );
  return {
    ...result,
    from,
    today,
    awaitingApproval,
    cities: allAssets.map((a) => a.city),
    /** True when some property had short-term revenue in the period. */
    hasShortTerm: result.rows.some((r) => r.shortTermHalalas !== 0),
  };
}
