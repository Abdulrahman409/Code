import type { ScopedDb } from "@/lib/db/scoped";
import type { DateText } from "@/lib/leases/dates";
import { WHOLE, type ShareLens } from "@/lib/shares/lens";
import type { ScenarioKind } from "./plan";
import { scenarioBasis, scenarioComparison } from "./queries";

/**
 * Properties with improvement scenarios (after-pilot item 7 step 3), for the
 * list page and its Excel file. Each property is worked out exactly as on its
 * own page, so the figures match; an owner sees their own properties by share.
 *
 * The leading option is the one with the largest gain in present value over
 * keeping the property as it is, or in net cash when no discount rate is in
 * force. It is shown only when it gains something.
 */

export type ListedOption = {
  scenarioId: string | null;
  kind: ScenarioKind;
  name: string;
  netCash: number;
  netCashChange: number | null;
  npv: number | null;
  npvChange: number | null;
  yieldOnValue: number | null;
  settledNet: number | null;
  paybackMonths: number | null;
};

export type ListedProperty = {
  assetId: string;
  code: string;
  name: string | null;
  type: string;
  ownerId: string;
  share: { parts: number; total: number } | null;
  options: ListedOption[];
  leading: ListedOption | null;
  /** Owners' preferred options: the scenario id, or null for keeping it as it is. */
  choices: { ownerId: string; scenarioId: string | null }[];
};

const gain = (o: ListedOption) => o.npvChange ?? o.netCashChange ?? 0;

export async function scenarioList(db: ScopedDb, today: DateText, lens: ShareLens = WHOLE) {
  const rows = await db.scenario.findMany({
    where: { kind: { not: "KEEP" } },
    select: { assetId: true },
    distinct: ["assetId"],
  });
  const terms = { horizonYears: null as number | null, discountRatePercent: null as number | null };
  const properties: ListedProperty[] = [];
  for (const { assetId } of rows) {
    const basis = await scenarioBasis(db, assetId, today);
    if (!basis) continue;
    Object.assign(terms, basis.terms);
    const c = scenarioComparison(basis, lens);
    if (!c) continue;
    const options: ListedOption[] = [
      {
        scenarioId: null,
        kind: "KEEP",
        name: "",
        netCash: c.keep.netCash,
        netCashChange: null,
        npv: c.keep.npv,
        npvChange: null,
        yieldOnValue: c.keep.yieldOnValue,
        settledNet: c.keep.settledNet,
        paybackMonths: null,
      },
      ...c.options.map((o) => ({
        scenarioId: o.scenario.id,
        kind: o.scenario.kind,
        name: o.scenario.name,
        netCash: o.netCash,
        netCashChange: o.netCashChange,
        npv: o.npv,
        npvChange: o.npvChange,
        yieldOnValue: o.yieldOnValue,
        settledNet: o.settledNet,
        paybackMonths: o.paybackMonths,
      })),
    ];
    const best = options
      .slice(1)
      .reduce<ListedOption | null>(
        (a, o) => (gain(o) > 0 && (a === null || gain(o) > gain(a)) ? o : a),
        null,
      );
    const choices = await db.scenarioChoice.findMany({
      where: { assetId },
      select: { ownerId: true, scenarioId: true },
    });
    properties.push({
      assetId,
      code: basis.asset.code,
      name: basis.asset.name,
      type: basis.asset.type,
      ownerId: basis.asset.ownerId,
      share: c.share,
      options,
      leading: best,
      choices,
    });
  }
  properties.sort((a, b) => a.code.localeCompare(b.code));
  return { terms, properties };
}
