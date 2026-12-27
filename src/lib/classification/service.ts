import type { ScopedDb } from "@/lib/db/scoped";
import { vacantFeeReport, whiteLandReport } from "@/lib/fees/queries";
import {
  ageArrears,
  collectedBy,
  daysOverdue,
  outstanding,
  type PaymentLine,
} from "@/lib/leases/arrears";
import { fromDbDate, toDbDate, type DateText } from "@/lib/leases/dates";
import { toHalalas } from "@/lib/leases/money";
import { WHOLE, type ShareLens } from "@/lib/shares/lens";
import { occupancyByUnit } from "@/lib/leases/queries";
import { shortTermOn } from "@/lib/shortterm/occupancy";
import {
  classify,
  conditionFrom,
  conditionSchema,
  STARTING_RULES,
  valueAtRisk,
  type AssetFacts,
  type Rule,
  type RuleFormInput,
} from "./rules";

/** Every stored rule, for the settings page, in the order they are tried. */
export async function ruleList(db: ScopedDb) {
  const rows = await db.classificationRule.findMany({
    orderBy: [{ priority: "asc" }, { name: "asc" }],
  });
  return rows.map((r) => {
    const parsed = conditionSchema.safeParse(r.condition);
    return {
      id: r.id,
      ownerId: r.ownerId,
      priority: r.priority,
      name: r.name,
      condition: parsed.success ? parsed.data : null,
      status: r.status,
      proposedAction: r.proposedAction,
      active: r.active,
      effectiveFrom: fromDbDate(r.effectiveFrom),
    };
  });
}
export type RuleRow = Awaited<ReturnType<typeof ruleList>>[number];

/** Active rules dated on or before `day`, with a readable condition. */
export function rulesInForce(rows: RuleRow[], day: DateText) {
  return rows.filter(
    (r): r is RuleRow & { condition: NonNullable<RuleRow["condition"]> } =>
      r.active && r.effectiveFrom <= day && r.condition !== null,
  );
}

export async function saveRule(db: ScopedDb, organizationId: string, input: RuleFormInput) {
  const data = {
    priority: input.priority,
    name: input.name,
    condition: conditionFrom(input),
    status: input.status,
    proposedAction: input.proposedAction,
    active: input.active,
    effectiveFrom: toDbDate(input.effectiveFrom),
  };
  if (input.ruleId) {
    // The scoped client finds nothing outside the user's organization.
    const existing = await db.classificationRule.findFirst({
      where: { id: input.ruleId },
      select: { id: true },
    });
    if (!existing) return null;
    await db.classificationRule.update({ where: { id: existing.id }, data });
    return existing.id;
  }
  const created = await db.classificationRule.create({ data: { organizationId, ...data } });
  return created.id;
}

/** Adds the starting rule set, only when the organization has no rules yet. */
export async function loadStartingRules(
  db: ScopedDb,
  organizationId: string,
  locale: "ar" | "en",
  today: DateText,
) {
  if ((await db.classificationRule.count()) > 0) return 0;
  for (const r of STARTING_RULES) {
    await db.classificationRule.create({
      data: {
        organizationId,
        priority: r.priority,
        name: r.name[locale],
        condition: r.condition,
        status: r.status,
        proposedAction: r.proposedAction[locale],
        active: true,
        effectiveFrom: toDbDate(today),
      },
    });
  }
  return STARTING_RULES.length;
}

/**
 * Every asset in the user's scope with its classification on `day`, ranked
 * by value at risk (FR-14, FR-15). Approved assets only are classified; the
 * others are counted as awaiting approval. Same permission as the fee
 * reports, whose roles see all of an owner's assets.
 *
 * Amounts pass through `lens`: an owner account counts its share of a
 * co-owned property (src/lib/shares/lens.ts). The classification itself
 * looks at the whole property.
 */
export async function classificationReport(
  db: ScopedDb,
  day: DateText,
  assetId?: string,
  lens: ShareLens = WHOLE,
) {
  const [assets, owners, units, rows, land, vacant] = await Promise.all([
    db.asset.findMany({
      where: assetId ? { id: assetId } : {},
      orderBy: { code: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        city: true,
        district: true,
        ownerId: true,
        reviewStatus: true,
        underDispute: true,
      },
    }),
    db.owner.findMany({ select: { id: true, name: true } }),
    db.unit.findMany({
      where: assetId ? { assetId } : {},
      select: { id: true, assetId: true, occupancy: true, vacancyStartDate: true },
    }),
    ruleList(db),
    whiteLandReport(db, day),
    vacantFeeReport(db, day, assetId),
  ]);
  const leases = await db.lease.findMany({
    where: { unitId: { in: units.map((u) => u.id) } },
    select: { id: true, unitId: true },
  });
  const payments = await db.payment.findMany({
    where: { leaseId: { in: leases.map((l) => l.id) } },
    select: {
      leaseId: true,
      dueDate: true,
      amountDue: true,
      amountCollected: true,
      collectionDate: true,
    },
  });
  const occupancy = await occupancyByUnit(db, units, day);
  // Units let by the night have no lease and are not vacant: left out of the counts.
  const nightly = await shortTermOn(
    db,
    units.map((u) => u.id),
    day,
  );

  const unitAsset = new Map(units.map((u) => [u.id, u.assetId]));
  const leaseAsset = new Map(leases.map((l) => [l.id, unitAsset.get(l.unitId)]));
  const linesByAsset = new Map<string, PaymentLine[]>();
  for (const p of payments) {
    const id = leaseAsset.get(p.leaseId);
    if (!id) continue;
    const line = {
      dueDate: fromDbDate(p.dueDate),
      amountDue: toHalalas(p.amountDue),
      // On a past day, money collected after it does not count yet.
      amountCollected: collectedBy(
        toHalalas(p.amountCollected),
        p.collectionDate ? fromDbDate(p.collectionDate) : null,
        day,
      ),
    };
    linesByAsset.set(id, [...(linesByAsset.get(id) ?? []), line]);
  }
  const landFee = new Map<string, number>();
  for (const o of land.owners) {
    for (const p of o.plots) if (p.status === "due") landFee.set(p.assetId, p.feeHalalas);
  }
  const vacantFee = new Map<string, number>();
  for (const b of vacant.buildings) if (b.status === "due") vacantFee.set(b.assetId, b.feeHalalas);
  const ownerName = new Map(owners.map((o) => [o.id, o.name]));
  const active = rulesInForce(rows, day);

  const classified = [];
  let awaitingApproval = 0;
  for (const a of assets) {
    if (a.reviewStatus !== "APPROVED") {
      awaitingApproval += 1;
      continue;
    }
    const lines = linesByAsset.get(a.id) ?? [];
    const owed = lines.filter((l) => outstanding(l) > 0 && daysOverdue(l, day) > 0);
    const own = units.filter((u) => u.assetId === a.id && !nightly.has(u.id));
    const facts: AssetFacts = {
      assetId: a.id,
      type: a.type,
      underDispute: a.underDispute === true,
      oldestArrearsDays: Math.max(0, ...owed.map((l) => daysOverdue(l, day))),
      unitCount: own.length,
      vacantUnitCount: own.filter((u) => occupancy.get(u.id)?.occupancy === "VACANT").length,
    };
    const rulesForOwner: Rule[] = active.filter(
      (r) => r.ownerId === null || r.ownerId === a.ownerId,
    );
    const rule = classify(facts, rulesForOwner);
    const whole = ageArrears(lines, day);
    // Each age band is split, and the total is their sum, so they always agree.
    const upTo90 = lens.part(a.id, whole.upTo90);
    const upTo365 = lens.part(a.id, whole.upTo365);
    const over365 = lens.part(a.id, whole.over365);
    const ageing = { upTo90, upTo365, over365, total: upTo90 + upTo365 + over365 };
    const arrearsHalalas = ageing.total;
    const whiteLandFeeHalalas = lens.part(a.id, landFee.get(a.id) ?? 0);
    const vacantFeeHalalas = lens.part(a.id, vacantFee.get(a.id) ?? 0);
    classified.push({
      assetId: a.id,
      code: a.code,
      name: a.name,
      type: a.type,
      city: a.city,
      district: a.district,
      ownerName: ownerName.get(a.ownerId) ?? lens.name(a.ownerId) ?? "",
      share: lens.share(a.id),
      status: rule?.status ?? null,
      proposedAction: rule?.proposedAction ?? null,
      ruleName: rule?.name ?? null,
      arrearsHalalas,
      arrearsAgeing: ageing,
      whiteLandFeeHalalas,
      vacantFeeHalalas,
      feesHalalas: whiteLandFeeHalalas + vacantFeeHalalas,
      unitCount: facts.unitCount,
      vacantUnitCount: facts.vacantUnitCount,
      valueAtRiskHalalas: valueAtRisk({ arrearsHalalas, whiteLandFeeHalalas, vacantFeeHalalas }),
    });
  }
  classified.sort(
    (x, y) => y.valueAtRiskHalalas - x.valueAtRiskHalalas || x.code.localeCompare(y.code),
  );
  return {
    assets: classified,
    awaitingApproval,
    unclassified: classified.filter((c) => c.status === null).length,
    ruleCount: active.length,
  };
}
