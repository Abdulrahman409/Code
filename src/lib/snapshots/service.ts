import { Prisma } from "@/generated/prisma/client";
import { dashboardAssets } from "@/lib/dashboard/owner";
import { getSnapshotDb, type ScopedDb } from "@/lib/db/scoped";
import { addDays, fromDbDate, toDbDate, type DateText } from "@/lib/leases/dates";
import { fromHalalas, toHalalas } from "@/lib/leases/money";
import { netIncomeReport } from "@/lib/net-income/queries";
import { shortTermNet } from "@/lib/shortterm/money";
import { storedHolders, type FrozenShares } from "@/lib/shares/frozen";
import { leftoverOrder } from "@/lib/shares/rules";
import { monthMoney, NO_MONEY } from "./figures";
import { monthEnd, monthsToFreeze } from "./months";

/**
 * Monthly snapshots (after-pilot item 10, decided 18 December 2026): freezing
 * a month's figures per approved property, as they stood on its last day.
 * The figures come from the same rules as the owner page and the net income
 * page, run for the month's last day.
 */

/** One property's frozen figures for a month, in halalas. */
export type AssetMonthFigures = {
  assetId: string;
  assetType: string;
  city: string;
  district: string | null;
  ownerId: string;
  agentId: string | null;
  rentDue: number;
  rentCollected: number;
  unitCount: number;
  letUnitCount: number;
  arrearsUpTo90: number;
  arrearsUpTo365: number;
  arrearsOver365: number;
  whiteLandFee: number;
  vacantFee: number;
  incomeInMonth: number;
  expensesInMonth: number;
  netIncome12: number;
  marketValue: number | null;
  purchasePrice: number | null;
};

/**
 * A month's figures for every approved property `db` can see, worked out
 * from the records as they stand now. Used to freeze a month and, later, to
 * tell whether corrections would change a frozen month.
 */
export async function monthFigures(db: ScopedDb, start: DateText): Promise<AssetMonthFigures[]> {
  const end = monthEnd(start);
  const [{ rows }, net, assets] = await Promise.all([
    dashboardAssets(db, end),
    netIncomeReport(db, end),
    db.asset.findMany({
      where: { reviewStatus: "APPROVED" },
      select: { id: true, type: true, city: true, district: true, ownerId: true, agentId: true },
    }),
  ]);
  const ids = rows.map((r) => r.assetId);
  const [units, expenses, nightly] = await Promise.all([
    db.unit.findMany({ where: { assetId: { in: ids } }, select: { id: true, assetId: true } }),
    db.expense.findMany({
      where: { assetId: { in: ids }, date: { gte: toDbDate(start), lte: toDbDate(end) } },
      select: { assetId: true, date: true, amount: true },
    }),
    shortTermNet(db, ids, start, addDays(end, 1)),
  ]);
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { id: true, unitId: true },
  });
  // Due in the month, or collected in it.
  const payments = await db.payment.findMany({
    where: {
      leaseId: { in: leases.map((l) => l.id) },
      OR: [
        { dueDate: { gte: toDbDate(start), lte: toDbDate(end) } },
        { collectionDate: { gte: toDbDate(start), lte: toDbDate(end) } },
      ],
    },
    select: {
      leaseId: true,
      dueDate: true,
      amountDue: true,
      amountCollected: true,
      collectionDate: true,
    },
  });
  const unitAsset = new Map(units.map((u) => [u.id, u.assetId]));
  const leaseAsset = new Map(leases.map((l) => [l.id, unitAsset.get(l.unitId)!]));
  const money = monthMoney(
    payments.map((p) => ({
      assetId: leaseAsset.get(p.leaseId)!,
      dueDate: fromDbDate(p.dueDate),
      amountDue: toHalalas(p.amountDue),
      amountCollected: toHalalas(p.amountCollected),
      collectionDate: p.collectionDate ? fromDbDate(p.collectionDate) : null,
    })),
    expenses.map((e) => ({
      assetId: e.assetId,
      date: fromDbDate(e.date),
      amount: toHalalas(e.amount),
    })),
    start,
    end,
  );
  const netById = new Map(net.rows.map((r) => [r.assetId, r]));
  const nightlyById = new Map(nightly.map((n) => [n.assetId, n.halalas]));
  const dims = new Map(assets.map((a) => [a.id, a]));

  return rows.map((r) => {
    const d = dims.get(r.assetId);
    const m = money.get(r.assetId) ?? NO_MONEY;
    const n = netById.get(r.assetId);
    return {
      assetId: r.assetId,
      assetType: r.type,
      city: d?.city ?? "",
      district: d?.district ?? null,
      ownerId: d?.ownerId ?? "",
      agentId: d?.agentId ?? null,
      rentDue: m.rentDue,
      rentCollected: m.rentCollected,
      unitCount: r.unitCount,
      letUnitCount: r.unitCount - r.vacantUnitCount,
      arrearsUpTo90: r.arrearsAgeing.upTo90,
      arrearsUpTo365: r.arrearsAgeing.upTo365,
      arrearsOver365: r.arrearsAgeing.over365,
      whiteLandFee: r.whiteLandFeeHalalas,
      vacantFee: r.vacantFeeHalalas,
      incomeInMonth: m.incomeInMonth + (nightlyById.get(r.assetId) ?? 0),
      expensesInMonth: m.expensesInMonth,
      netIncome12: n?.netHalalas ?? 0,
      marketValue: r.valueHalalas,
      purchasePrice: n?.purchaseHalalas ?? null,
    };
  });
}

/**
 * The deed's shares of the co-owned properties among `assetIds`, as they
 * stand now, to freeze with the month (co-owned properties step 3). The
 * holders are stored in leftover order, so the split never changes later.
 */
async function monthShares(db: ScopedDb, assetIds: string[]) {
  const out = new Map<string, FrozenShares>();
  if (!assetIds.length) return out;
  const [assets, shares] = await Promise.all([
    db.asset.findMany({
      where: { id: { in: assetIds }, shareTotal: { not: null } },
      select: { id: true, shareTotal: true },
    }),
    db.assetShare.findMany({
      where: { assetId: { in: assetIds } },
      select: { assetId: true, ownerId: true, parts: true },
    }),
  ]);
  if (!assets.length) return out;
  const owners = await db.owner.findMany({
    where: { id: { in: [...new Set(shares.map((s) => s.ownerId))] } },
    select: { id: true, name: true },
  });
  const name = new Map(owners.map((o) => [o.id, o.name]));
  for (const a of assets) {
    const holders = shares
      .filter((s) => s.assetId === a.id)
      .map((s) => ({ ownerId: s.ownerId, parts: s.parts, name: name.get(s.ownerId) ?? "" }));
    if (holders.length < 2) continue;
    out.set(a.id, { total: a.shareTotal!, holders: storedHolders(leftoverOrder(holders)) });
  }
  return out;
}

const money = (h: number) => fromHalalas(h);
const maybe = (h: number | null) => (h === null ? null : fromHalalas(h));

const isTaken = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/** A month left unfinished this long was abandoned (the server stopped mid-way). */
const ABANDONED_MS = 120_000;
const WAIT_STEP_MS = 200;
const WAIT_MAX_MS = 20_000;

/**
 * Waits while another request writes this month. True once the month is
 * ready, false if it went away or is still unfinished when the wait ends.
 */
async function waitForMonth(db: ScopedDb, start: DateText) {
  for (let waited = 0; ; waited += WAIT_STEP_MS) {
    const row = await db.snapshotMonth.findFirst({
      where: { month: toDbDate(start) },
      select: { ready: true },
    });
    if (!row) return false;
    if (row.ready) return true;
    if (waited >= WAIT_MAX_MS) return false;
    await new Promise((r) => setTimeout(r, WAIT_STEP_MS));
  }
}

/**
 * Freezes one month for the company. The month is claimed first, its rows
 * written, and only then marked ready, so no page ever sees a month with
 * some of its rows. Returns whether the month is now frozen.
 */
async function freezeMonth(
  db: ScopedDb,
  organizationId: string,
  start: DateText,
  rebuilt: boolean,
) {
  const figures = await monthFigures(db, start);
  const shares = await monthShares(
    db,
    figures.map((f) => f.assetId),
  );
  let claimed: { id: string };
  try {
    // The unique month is the claim: a second request at the same moment
    // stops here and waits for the first to finish.
    claimed = await db.snapshotMonth.create({
      data: { organizationId, month: toDbDate(start), rebuilt, ready: false },
      select: { id: true },
    });
  } catch (err) {
    if (isTaken(err)) return waitForMonth(db, start);
    throw err;
  }
  try {
    if (figures.length) {
      await db.assetMonth.createMany({
        data: figures.map((f) => ({
          organizationId,
          snapshotMonthId: claimed.id,
          month: toDbDate(start),
          assetId: f.assetId,
          assetType: f.assetType as never,
          city: f.city,
          district: f.district,
          ownerId: f.ownerId,
          agentId: f.agentId,
          rentDue: money(f.rentDue),
          rentCollected: money(f.rentCollected),
          unitCount: f.unitCount,
          letUnitCount: f.letUnitCount,
          arrearsUpTo90: money(f.arrearsUpTo90),
          arrearsUpTo365: money(f.arrearsUpTo365),
          arrearsOver365: money(f.arrearsOver365),
          whiteLandFee: money(f.whiteLandFee),
          vacantFee: money(f.vacantFee),
          incomeInMonth: money(f.incomeInMonth),
          expensesInMonth: money(f.expensesInMonth),
          netIncome12: money(f.netIncome12),
          marketValue: maybe(f.marketValue),
          purchasePrice: maybe(f.purchasePrice),
          shareTotal: shares.get(f.assetId)?.total ?? null,
          shareHolders: shares.get(f.assetId)?.holders ?? Prisma.DbNull,
        })),
      });
    }
    await db.snapshotMonth.update({ where: { id: claimed.id }, data: { ready: true } });
  } catch (err) {
    // Never leave a month claimed without its rows; the next request tries again.
    await db.snapshotMonth.delete({ where: { id: claimed.id } });
    throw err;
  }
  return true;
}

/**
 * Freezes every month that has ended since the latest frozen one (the last
 * twelve on the first run). Called before every page, action and route of a
 * signed-in user, so nothing entered after a month ends can reach it. When
 * all is frozen it costs one small query.
 */
export async function ensureSnapshots(organizationId: string, today: DateText) {
  const db = getSnapshotDb(organizationId);
  let latest = await db.snapshotMonth.findFirst({
    orderBy: { month: "desc" },
    select: { id: true, month: true, ready: true, frozenAt: true },
  });
  if (latest && !latest.ready) {
    // Months are frozen in order, so an unfinished one is always the latest.
    if (Date.now() - latest.frozenAt.getTime() > ABANDONED_MS) {
      await db.snapshotMonth.deleteMany({ where: { id: latest.id, ready: false } });
    } else if (!(await waitForMonth(db, fromDbDate(latest.month)))) {
      return;
    }
    latest = await db.snapshotMonth.findFirst({
      orderBy: { month: "desc" },
      select: { id: true, month: true, ready: true, frozenAt: true },
    });
    if (latest && !latest.ready) return;
  }
  const frozen = latest ? [fromDbDate(latest.month)] : [];
  for (const m of monthsToFreeze(frozen, today)) {
    // Stop at a month that could not be finished, so no gap is left behind it.
    if (!(await freezeMonth(db, organizationId, m.month, m.rebuilt))) return;
  }
}
