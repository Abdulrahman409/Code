import type { Prisma } from "@/generated/prisma/client";
import { InputError, type UserContext } from "@/lib/authz/types";
import { assetValueHalalas } from "@/lib/dashboard/owner";
import type { ScopedDb } from "@/lib/db/scoped";
import { vacantFeeReport, whiteLandReport } from "@/lib/fees/queries";
import { addMonths, toDbDate } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import type { ShareLens } from "@/lib/shares/lens";
import { compareOptions } from "./calc";
import {
  byShare,
  parseScenarioForm,
  toInput,
  type Baseline,
  type FeeKind,
  type ScenarioFields,
  type ScenarioKind,
} from "./plan";
import { scenarioSettingHistory, scenarioSettingsInForce, scenarioTerms } from "./settings";

/**
 * Scenarios on the property page (after-pilot item 7 step 2). Everything is
 * read through the user's scoped client, so an owner reaches only their own
 * properties, and a property of another company is simply not found.
 */

const text = (d: Prisma.Decimal | null) => (d === null ? null : d.toString());

const SCENARIO_SELECT = {
  id: true,
  kind: true,
  name: true,
  note: true,
  rentGrowthPercent: true,
  annualExpenses: true,
  worksCost: true,
  worksMonths: true,
  salePrice: true,
  sellingCosts: true,
  unitPlans: true,
  updatedAt: true,
} as const;

type ScenarioRow = Prisma.ScenarioGetPayload<{ select: typeof SCENARIO_SELECT }>;

export type SavedScenario = ScenarioFields & {
  id: string;
  name: string;
  note: string | null;
};

function saved(r: ScenarioRow): SavedScenario {
  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    note: r.note,
    rentGrowthPercent: r.rentGrowthPercent.toString(),
    annualExpenses: text(r.annualExpenses),
    worksCost: text(r.worksCost),
    worksMonths: r.worksMonths,
    salePrice: text(r.salePrice),
    sellingCosts: text(r.sellingCosts),
    unitPlans: r.unitPlans,
  };
}

/** The property, its starting point from the records, and its saved scenarios. */
export async function scenarioBasis(db: ScopedDb, assetId: string, today: string) {
  const asset = await db.asset.findFirst({
    where: { id: assetId },
    select: { id: true, code: true, name: true, type: true, ownerId: true, areaSqm: true },
  });
  if (!asset) return null;

  const [units, rows, history, land, details] = await Promise.all([
    db.unit.findMany({
      where: { assetId },
      orderBy: { code: "asc" },
      select: { id: true, code: true },
    }),
    db.scenario.findMany({
      where: { assetId },
      orderBy: { createdAt: "asc" },
      select: SCENARIO_SELECT,
    }),
    scenarioSettingHistory(db),
    asset.type === "LAND"
      ? db.landDetails.findFirst({ where: { assetId }, select: { pricePerSqm: true } })
      : null,
    asset.type === "WAREHOUSE"
      ? db.warehouseDetails.findFirst({ where: { assetId }, select: { marketValue: true } })
      : asset.type === "BUILDING"
        ? db.buildingDetails.findFirst({ where: { assetId }, select: { marketValue: true } })
        : asset.type === "REST_HOUSE"
          ? db.restHouseDetails.findFirst({ where: { assetId }, select: { marketValue: true } })
          : null,
  ]);

  const day = toDbDate(today);
  const [leases, expenses] = await Promise.all([
    db.lease.findMany({
      where: {
        unitId: { in: units.map((u) => u.id) },
        startDate: { lte: day },
        endDate: { gte: day },
      },
      orderBy: { startDate: "asc" },
      select: { unitId: true, annualRent: true },
    }),
    db.expense.aggregate({
      where: { assetId, date: { gt: toDbDate(addMonths(today, -12)), lte: day } },
      _sum: { amount: true },
    }),
  ]);
  // The latest lease in force wins if two overlap on the same unit.
  const rent = new Map(leases.map((l) => [l.unitId, toHalalas(l.annualRent)]));

  let fee: Baseline["fee"] = { kind: "none", annual: 0 };
  if (asset.type === "BUILDING") {
    const b = (await vacantFeeReport(db, today, asset.id)).buildings[0];
    if (b?.status === "due") fee = { kind: "vacant", annual: b.feeHalalas };
  } else if (asset.type === "LAND") {
    const r = await whiteLandReport(db, today, asset.ownerId);
    const plot =
      r.owners.flatMap((o) => o.plots).find((p) => p.assetId === asset.id) ??
      r.coOwnedPending.find((p) => p.assetId === asset.id);
    if (plot?.status === "due") fee = { kind: "land", annual: plot.feeHalalas };
    else if (plot?.status === "coOwnedPending") fee = { kind: "pending" as FeeKind, annual: 0 };
  }

  const marketValue = assetValueHalalas(
    asset.type === "LAND"
      ? { type: "LAND", areaSqm: text(asset.areaSqm), pricePerSqm: text(land?.pricePerSqm ?? null) }
      : { type: asset.type, marketValue: text(details?.marketValue ?? null) },
  );

  const baseline: Baseline = {
    units: units.map((u) => ({ unitId: u.id, code: u.code, currentRent: rent.get(u.id) ?? null })),
    expenses12: expenses._sum.amount ? toHalalas(expenses._sum.amount) : 0,
    fee,
    marketValue,
  };
  const all = rows.map(saved);
  return {
    asset,
    baseline,
    terms: scenarioTerms(scenarioSettingsInForce(history, today)),
    keep: all.find((s) => s.kind === "KEEP") ?? null,
    options: all.filter((s) => s.kind !== "KEEP"),
  };
}

export type ScenarioBasis = NonNullable<Awaited<ReturnType<typeof scenarioBasis>>>;

/**
 * Every option against "keep as it is", worked out on the whole property and
 * then given as the viewer's share (a co-owner sees their part of the money).
 * Null when the period is not set in Settings.
 */
export function scenarioComparison(basis: ScenarioBasis, lens: ShareLens) {
  const { terms, baseline, keep, options } = basis;
  if (terms.horizonYears === null) return null;
  const t = { horizonYears: terms.horizonYears, discountRatePercent: terms.discountRatePercent };
  const keepInput = toInput(keep, baseline) as Extract<
    ReturnType<typeof toInput>,
    { kind: "keep" }
  >;
  const result = compareOptions(
    keepInput,
    options.map((o) => toInput(o, baseline, keep)),
    t,
    baseline.marketValue,
  );
  const part = (h: number) => lens.part(basis.asset.id, h);
  return {
    keep: byShare(result.keep, part),
    options: result.options.map((r, i) => ({ ...byShare(r, part), scenario: options[i] })),
    share: lens.share(basis.asset.id),
  };
}

/** The owners' preferred options on a property (null scenario = keep as it is). */
export async function scenarioChoices(db: ScopedDb, assetId: string) {
  return db.scenarioChoice.findMany({
    where: { assetId },
    select: { ownerId: true, scenarioId: true },
  });
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

type Values = Record<string, string | undefined>;

/**
 * Saves a new option, an edit, or the property's starting point (KEEP).
 * The property and scenario must be visible to the user; the unit rows must
 * be units of the property.
 */
export async function saveScenario(
  db: ScopedDb,
  user: UserContext,
  values: Values,
): Promise<string> {
  const assetId = (values.assetId ?? "").trim();
  const scenarioId = (values.scenarioId ?? "").trim();
  const asset = await db.asset.findFirst({ where: { id: assetId }, select: { id: true } });
  if (!asset) throw new InputError({ _form: "notFound" });

  const existing = scenarioId
    ? await db.scenario.findFirst({
        where: { id: scenarioId, assetId },
        select: { id: true, kind: true },
      })
    : null;
  if (scenarioId && !existing) throw new InputError({ _form: "notFound" });
  const kind = (existing?.kind ?? values.kind) as ScenarioKind;
  if (!["KEEP", "LEASE", "RENOVATE", "SELL"].includes(kind)) {
    throw new InputError({ _form: "invalid" });
  }

  const units = await db.unit.findMany({ where: { assetId }, select: { id: true } });
  const parsed = parseScenarioForm(
    values,
    kind,
    units.map((u) => u.id),
  );
  if ("errors" in parsed) throw new InputError(parsed.errors);
  const { data } = parsed;
  const row = {
    name: data.name,
    note: data.note,
    rentGrowthPercent: data.rentGrowthPercent,
    annualExpenses: data.annualExpenses,
    worksCost: data.worksCost,
    worksMonths: data.worksMonths,
    salePrice: data.salePrice,
    sellingCosts: data.sellingCosts,
    unitPlans: data.unitPlans ?? undefined,
  };

  // One starting point per property: a second KEEP edits the first.
  const keep =
    !existing && kind === "KEEP"
      ? await db.scenario.findFirst({ where: { assetId, kind: "KEEP" }, select: { id: true } })
      : null;
  const target = existing ?? keep;
  if (target) {
    await db.scenario.update({ where: { id: target.id }, data: row });
    return assetId;
  }
  await db.scenario.create({
    data: {
      ...row,
      organizationId: user.organizationId,
      assetId,
      kind,
      createdById: user.userId,
    },
  });
  return assetId;
}

/** Deletes an option, or resets the starting point to the records (KEEP). */
export async function deleteScenario(db: ScopedDb, scenarioId: string): Promise<string> {
  const row = await db.scenario.findFirst({
    where: { id: scenarioId },
    select: { id: true, assetId: true },
  });
  if (!row) throw new InputError({ _form: "notFound" });
  // Choices of this option go back to "none recorded"; done here so the audit log has them.
  await db.scenarioChoice.deleteMany({ where: { scenarioId } });
  await db.scenario.delete({ where: { id: scenarioId } });
  return row.assetId;
}

/** An owner marks the option they prefer ("keep" for keeping it as it is). */
export async function preferScenario(
  db: ScopedDb,
  user: UserContext,
  assetId: string,
  choice: string,
): Promise<void> {
  if (!user.ownerId) throw new InputError({ _form: "notFound" });
  const asset = await db.asset.findFirst({ where: { id: assetId }, select: { id: true } });
  if (!asset) throw new InputError({ _form: "notFound" });
  let scenarioId: string | null = null;
  if (choice !== "keep") {
    const s = await db.scenario.findFirst({
      where: { id: choice, assetId, kind: { not: "KEEP" } },
      select: { id: true },
    });
    if (!s) throw new InputError({ _form: "notFound" });
    scenarioId = s.id;
  }
  // The scoped client filters by plain fields, so the two-part key is matched as such.
  const where = { assetId, ownerId: user.ownerId };
  const existing = await db.scenarioChoice.findFirst({ where, select: { scenarioId: true } });
  if (!existing) {
    await db.scenarioChoice.create({
      data: { organizationId: user.organizationId, ...where, scenarioId },
    });
  } else if (existing.scenarioId !== scenarioId) {
    await db.scenarioChoice.updateMany({ where, data: { scenarioId } });
  }
}
