import { fromHalalas, toHalalas } from "@/lib/leases/money";
import type { ComparedOption, OptionInput, OptionResult, UnitPlan } from "./calc";

/**
 * From what the manager saves to what the calculation in ./calc.ts takes
 * (after-pilot item 7 step 2, rules agreed 19 December 2026). Pure, so it is
 * checked in tests/unit/scenario-plan.test.ts.
 *
 * - The starting point comes from the records: the lease in force today on
 *   each unit (renewed at the same rent), the last 12 months' expenses and
 *   today's fee. The manager may change it once per property (the KEEP row).
 * - An empty expenses field or unit row falls back to the starting point.
 *   The yearly rent increase is saved with each option.
 * - The vacant property fee stops from the first month any unit earns rent;
 *   it never stops when nothing is let. The white land fee never stops.
 *   A sale ends every fee.
 */

export const SCENARIO_KINDS = ["KEEP", "LEASE", "RENOVATE", "SELL"] as const;
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];
/** The options the manager adds; KEEP is the starting point. */
export const OPTION_KINDS = ["LEASE", "RENOVATE", "SELL"] as const;

/** Longest horizon in months (30 years). */
export const MAX_MONTH = 360;
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;
const WHOLE = /^\d{1,3}$/;
const NAME_MAX = 80;
const NOTE_MAX = 500;

export type FeeKind = "vacant" | "land" | "none" | "pending";

export type Baseline = {
  units: { unitId: string; code: string; currentRent: number | null }[];
  /** Expenses of the last 12 months, in halalas. */
  expenses12: number;
  fee: { kind: FeeKind; annual: number };
  marketValue: number | null;
};

export type StoredPlan = { unitId: string; annualRent: string; fromMonth: number | null };

export type ScenarioFields = {
  kind: ScenarioKind;
  rentGrowthPercent: string;
  annualExpenses: string | null;
  worksCost: string | null;
  worksMonths: number | null;
  salePrice: string | null;
  sellingCosts: string | null;
  unitPlans: unknown;
};

export type ScenarioData = Omit<ScenarioFields, "unitPlans"> & {
  name: string;
  note: string | null;
  unitPlans: StoredPlan[] | null;
};

/** Saved unit plans, keeping only well-formed rows for units of this property. */
export function readPlans(json: unknown, unitIds: string[]): Map<string, UnitPlan> {
  const out = new Map<string, UnitPlan>();
  if (!Array.isArray(json)) return out;
  const known = new Set(unitIds);
  for (const row of json) {
    if (typeof row !== "object" || row === null) continue;
    const { unitId, annualRent, fromMonth } = row as Record<string, unknown>;
    if (typeof unitId !== "string" || !known.has(unitId) || out.has(unitId)) continue;
    if (typeof annualRent !== "string" || !MONEY.test(annualRent)) continue;
    const from =
      fromMonth === null
        ? null
        : Number.isInteger(fromMonth) && (fromMonth as number) >= 1
          ? Math.min(fromMonth as number, MAX_MONTH)
          : undefined;
    if (from === undefined) continue;
    out.set(unitId, { annualRent: toHalalas(annualRent), fromMonth: from });
  }
  return out;
}

/** The units as the records stand: let units from month 1 at today's rent. */
export function recordPlans(b: Baseline): Map<string, UnitPlan> {
  return new Map(
    b.units.map((u) => [
      u.unitId,
      u.currentRent === null
        ? { annualRent: 0, fromMonth: null }
        : { annualRent: u.currentRent, fromMonth: 1 },
    ]),
  );
}

function feePlan(b: Baseline, units: UnitPlan[], works: number) {
  if (b.fee.kind === "vacant") {
    const starts = units
      .filter((u) => u.fromMonth !== null)
      .map((u) => Math.max(u.fromMonth!, works + 1));
    return { annual: b.fee.annual, stopsFromMonth: starts.length ? Math.min(...starts) : null };
  }
  if (b.fee.kind === "land") return { annual: b.fee.annual, stopsFromMonth: null };
  return { annual: 0, stopsFromMonth: null };
}

/**
 * The calculation input for a saved option, or for "keep as it is" when
 * `s` is null (or the KEEP row). Options other than KEEP start from `keep`,
 * the starting point after the manager's changes.
 */
export function toInput(s: ScenarioFields | null, b: Baseline, keep?: ScenarioFields | null) {
  const kind = s?.kind ?? "KEEP";
  if (kind === "SELL") {
    return {
      kind: "sell",
      salePrice: s?.salePrice ? toHalalas(s.salePrice) : (b.marketValue ?? 0),
      sellingCosts: s?.sellingCosts ? toHalalas(s.sellingCosts) : 0,
    } satisfies OptionInput;
  }
  const ids = b.units.map((u) => u.unitId);
  const start = kind === "KEEP" ? null : (keep ?? null);
  const plans = new Map([
    ...recordPlans(b),
    ...readPlans(start?.unitPlans, ids),
    ...readPlans(s?.unitPlans, ids),
  ]);
  const units = ids.map((id) => plans.get(id)!);
  const expenses = s?.annualExpenses ?? start?.annualExpenses ?? null;
  // Each option keeps its own increase; its form starts from the starting point's.
  const growth = s?.rentGrowthPercent ?? "0";
  const works = kind === "RENOVATE" ? (s?.worksMonths ?? 0) : 0;
  const running = {
    units,
    annualExpenses: expenses === null ? b.expenses12 : toHalalas(expenses),
    fee: feePlan(b, units, works),
    rentGrowthPercent: Number(growth),
  };
  if (kind === "RENOVATE") {
    return {
      kind: "renovate",
      worksCost: s?.worksCost ? toHalalas(s.worksCost) : 0,
      worksMonths: works,
      ...running,
    } satisfies OptionInput;
  }
  return { kind: kind === "KEEP" ? "keep" : "lease", ...running } satisfies OptionInput;
}

/** The values a form starts with: the saved row, or for a new option the starting point. */
export function formDefaults(
  kind: ScenarioKind,
  b: Baseline,
  keep: ScenarioFields | null,
  saved: (ScenarioFields & { name: string; note: string | null }) | null,
): Record<string, string> {
  const v: Record<string, string> = { kind, name: saved?.name ?? "", note: saved?.note ?? "" };
  if (kind === "SELL") {
    v.salePrice = saved?.salePrice ?? (b.marketValue === null ? "" : fromHalalas(b.marketValue));
    v.sellingCosts = saved?.sellingCosts ?? "";
    return v;
  }
  const from = saved ?? (kind === "KEEP" ? null : keep);
  const input = toInput(from ? { ...from, kind } : null, b, kind === "KEEP" ? null : keep);
  if (input.kind === "sell") return v;
  v.rentGrowthPercent = from?.rentGrowthPercent ?? keep?.rentGrowthPercent ?? "0";
  v.annualExpenses = from?.annualExpenses ?? "";
  b.units.forEach((u, i) => {
    const p = input.units[i];
    v[`unit_${i}`] = u.unitId;
    v[`rent_${i}`] = p.fromMonth === null && p.annualRent === 0 ? "" : fromHalalas(p.annualRent);
    v[`from_${i}`] = p.fromMonth === null ? "" : String(p.fromMonth);
  });
  if (kind === "RENOVATE") {
    v.worksCost = saved?.worksCost ?? "";
    v.worksMonths = saved?.worksMonths === null || !saved ? "" : String(saved.worksMonths);
  }
  return v;
}

type Values = Record<string, string | undefined>;
type Parsed = { data: ScenarioData } | { errors: Record<string, string> };

/**
 * Reads the scenario form. Errors are message keys under form.errors.
 * Unit rows are numbered fields: unit_0 (the unit id), rent_0, from_0.
 */
export function parseScenarioForm(values: Values, kind: ScenarioKind, unitIds: string[]): Parsed {
  const errors: Record<string, string> = {};
  const text = (k: string) => (values[k] ?? "").trim();
  const money = (k: string, required: boolean): string | null => {
    const raw = text(k);
    if (raw === "") {
      if (required) errors[k] = "required";
      return null;
    }
    if (!MONEY.test(raw)) {
      errors[k] = "money";
      return null;
    }
    return raw;
  };

  let name = text("name");
  if (kind === "KEEP") name = "";
  else if (name === "") errors.name = "required";
  else if (name.length > NAME_MAX) errors.name = "tooLong";
  const note = text("note");
  if (note.length > NOTE_MAX) errors.note = "tooLong";

  const data: ScenarioData = {
    kind,
    name,
    note: note || null,
    rentGrowthPercent: "0",
    annualExpenses: null,
    worksCost: null,
    worksMonths: null,
    salePrice: null,
    sellingCosts: null,
    unitPlans: null,
  };

  if (kind === "SELL") {
    data.salePrice = money("salePrice", true);
    data.sellingCosts = money("sellingCosts", false);
  } else {
    const growth = text("rentGrowthPercent") || "0";
    if (!PERCENT.test(growth) || Number(growth) > 100) errors.rentGrowthPercent = "percent";
    else data.rentGrowthPercent = growth;
    data.annualExpenses = money("annualExpenses", false);

    const indexes = Object.keys(values)
      .map((k) => /^(?:unit|rent|from)_(\d{1,3})$/.exec(k)?.[1])
      .filter((x): x is string => x !== undefined)
      .map(Number);
    const known = new Set(unitIds);
    const seen = new Set<string>();
    const plans: StoredPlan[] = [];
    for (const i of [...new Set(indexes)].sort((a, b) => a - b)) {
      const unitId = text(`unit_${i}`);
      if (!known.has(unitId) || seen.has(unitId)) {
        errors._form = "notFound";
        continue;
      }
      seen.add(unitId);
      const rentRaw = text(`rent_${i}`);
      const fromRaw = text(`from_${i}`);
      if (rentRaw === "" && fromRaw === "") {
        plans.push({ unitId, annualRent: "0", fromMonth: null });
        continue;
      }
      const rent = money(`rent_${i}`, true);
      let from: number | null = null;
      if (fromRaw === "") errors[`from_${i}`] = "required";
      else if (!WHOLE.test(fromRaw) || Number(fromRaw) < 1 || Number(fromRaw) > MAX_MONTH)
        errors[`from_${i}`] = "monthNumber";
      else from = Number(fromRaw);
      if (rent !== null && from !== null) plans.push({ unitId, annualRent: rent, fromMonth: from });
    }
    data.unitPlans = plans;

    if (kind === "RENOVATE") {
      data.worksCost = money("worksCost", true);
      const raw = text("worksMonths");
      if (raw === "") errors.worksMonths = "required";
      else if (!WHOLE.test(raw) || Number(raw) > MAX_MONTH) errors.worksMonths = "worksMonths";
      else data.worksMonths = Number(raw);
    }
  }
  return Object.keys(errors).length ? { errors } : { data };
}

/** An option's money as the viewer's share; percentages and months stay as they are. */
export function byShare<T extends OptionResult | ComparedOption>(
  r: T,
  part: (halalas: number) => number,
): T {
  const out = {
    ...r,
    years: r.years.map((y) => ({
      rent: part(y.rent),
      expenses: part(y.expenses),
      fee: part(y.fee),
      oneOff: part(y.oneOff),
      cash: part(y.cash),
    })),
    netCash: part(r.netCash),
    npv: r.npv === null ? null : part(r.npv),
    settledNet: r.settledNet === null ? null : part(r.settledNet),
  };
  if ("netCashChange" in r) {
    const c = r as ComparedOption;
    Object.assign(out, {
      netCashChange: part(c.netCashChange),
      npvChange: c.npvChange === null ? null : part(c.npvChange),
    });
  }
  return out as T;
}
