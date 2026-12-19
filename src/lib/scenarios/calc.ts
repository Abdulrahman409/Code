/**
 * Improvement scenarios (after-pilot item 7, rules agreed 19 December 2026).
 * Each option for a property is worked out year by year over the horizon and
 * compared with "keep as it is". Pure, so every figure can be checked by hand
 * in tests/unit/scenarios.test.ts. Money in halalas.
 *
 * - Year 0 is now: a works cost or a sale counts there, not discounted.
 * - Years 1 to N: each year's cash counts at the end of the year, so its
 *   present value is the cash divided by (1 + rate) to the power of the year.
 * - A unit earns its yearly rent from its start month (month 1 is the first
 *   month), a twelfth for each month it is let. Rents stay flat unless a
 *   yearly increase is given, applied from year 2.
 * - Expenses are a yearly total, paid in every year, also during works.
 * - A fee is a yearly amount charged a twelfth a month until the month it
 *   stops (never, when it does not stop).
 * - Renovate: no rent from any unit during the works months; the works cost
 *   is paid when the works start, now.
 * - Sell: the sale price less selling costs now, then nothing.
 * - Each year's rent and fee is rounded to the halala; present values too.
 */

export type UnitPlan = {
  /** Yearly rent once let. */
  annualRent: number;
  /** First month the unit earns rent (1 = the first month); null = not let within the horizon. */
  fromMonth: number | null;
};

export type FeePlan = {
  /** Yearly fee while it applies. */
  annual: number;
  /** First month without the fee; null = charged throughout. */
  stopsFromMonth: number | null;
};

type Running = {
  units: UnitPlan[];
  annualExpenses: number;
  fee: FeePlan;
  /** Yearly rent increase in percent, from year 2. */
  rentGrowthPercent: number;
};

export type OptionInput =
  | ({ kind: "keep" } & Running)
  | ({ kind: "lease" } & Running)
  | ({ kind: "renovate"; worksCost: number; worksMonths: number } & Running)
  | { kind: "sell"; salePrice: number; sellingCosts: number };

export type Terms = {
  horizonYears: number;
  /** Null when no rate is in force: no present values. */
  discountRatePercent: number | null;
};

export type OptionResult = {
  kind: OptionInput["kind"];
  /** Cash by year, year 0 first. */
  years: { rent: number; expenses: number; fee: number; oneOff: number; cash: number }[];
  netCash: number;
  npv: number | null;
  /** Yearly net once the change is done (no growth), over the market value, in percent. */
  yieldOnValue: number | null;
  /** The settled yearly net income the yield uses. */
  settledNet: number | null;
};

export type ComparedOption = OptionResult & {
  /** Against "keep as it is". */
  netCashChange: number;
  npvChange: number | null;
  /** Months until the extra cash against "keep as it is" pays back a cost; null without a cost or past the horizon. */
  paybackMonths: number | null;
};

const EPS = 1e-6;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Months of year `y` (1-based) from month `start` on. */
function monthsFrom(start: number, y: number): number {
  const first = 12 * (y - 1) + 1;
  return clamp(12 * y - Math.max(start, first) + 1, 0, 12);
}

/** Months of year `y` before month `stop`. */
function monthsBefore(stop: number | null, y: number): number {
  if (stop === null) return 12;
  const first = 12 * (y - 1) + 1;
  return clamp(Math.min(stop - 1, 12 * y) - first + 1, 0, 12);
}

const worksMonths = (o: OptionInput) => (o.kind === "renovate" ? o.worksMonths : 0);
const startOf = (u: UnitPlan, works: number) =>
  u.fromMonth === null ? null : Math.max(u.fromMonth, works + 1);

/** Rent in month `m` (1-based), as a fraction of halalas; used for payback. */
function monthCash(o: OptionInput, m: number): number {
  if (o.kind === "sell") return 0;
  const y = Math.ceil(m / 12);
  const growth = (1 + o.rentGrowthPercent / 100) ** (y - 1);
  const works = worksMonths(o);
  let rent = 0;
  for (const u of o.units) {
    const s = startOf(u, works);
    if (s !== null && m >= s) rent += (u.annualRent / 12) * growth;
  }
  const fee = o.fee.stopsFromMonth === null || m < o.fee.stopsFromMonth ? o.fee.annual / 12 : 0;
  return rent - o.annualExpenses / 12 - fee;
}

function oneOffOf(o: OptionInput): number {
  if (o.kind === "renovate") return -o.worksCost;
  if (o.kind === "sell") return o.salePrice - o.sellingCosts;
  return 0;
}

export function runOption(o: OptionInput, terms: Terms, marketValue: number | null): OptionResult {
  const years: OptionResult["years"] = [];
  const oneOff = oneOffOf(o);
  years.push({ rent: 0, expenses: 0, fee: 0, oneOff, cash: oneOff });
  for (let y = 1; y <= terms.horizonYears; y++) {
    if (o.kind === "sell") {
      years.push({ rent: 0, expenses: 0, fee: 0, oneOff: 0, cash: 0 });
      continue;
    }
    const growth = (1 + o.rentGrowthPercent / 100) ** (y - 1);
    const works = worksMonths(o);
    let rent = 0;
    for (const u of o.units) {
      const s = startOf(u, works);
      if (s !== null) rent += (u.annualRent / 12) * monthsFrom(s, y) * growth;
    }
    const r = Math.round(rent + EPS);
    const fee = Math.round((o.fee.annual / 12) * monthsBefore(o.fee.stopsFromMonth, y) + EPS);
    years.push({
      rent: r,
      expenses: o.annualExpenses,
      fee,
      oneOff: 0,
      cash: r - o.annualExpenses - fee,
    });
  }
  const netCash = years.reduce((a, y) => a + y.cash, 0);
  const rate = terms.discountRatePercent;
  const npv =
    rate === null
      ? null
      : Math.round(years.reduce((a, y, i) => a + y.cash / (1 + rate / 100) ** i, 0) + EPS);

  let settledNet: number | null = null;
  if (o.kind !== "sell") {
    const rent = o.units.reduce((a, u) => a + (u.fromMonth === null ? 0 : u.annualRent), 0);
    settledNet = rent - o.annualExpenses - (o.fee.stopsFromMonth === null ? o.fee.annual : 0);
  }
  const yieldOnValue =
    settledNet === null || marketValue === null || marketValue <= 0
      ? null
      : (settledNet / marketValue) * 100;
  return { kind: o.kind, years, netCash, npv, yieldOnValue, settledNet };
}

/** Months until the extra cash against "keep" pays back the cost now; null if it never does. */
function payback(o: OptionInput, keep: OptionInput, horizonYears: number): number | null {
  if (o.kind !== "renovate" || o.worksCost <= 0) return null;
  let total = -o.worksCost;
  for (let m = 1; m <= horizonYears * 12; m++) {
    total += monthCash(o, m) - monthCash(keep, m);
    if (total >= -EPS) return m;
  }
  return null;
}

/** Every option worked out and set against "keep as it is", which comes first. */
export function compareOptions(
  keep: OptionInput & { kind: "keep" },
  options: OptionInput[],
  terms: Terms,
  marketValue: number | null,
): { keep: OptionResult; options: ComparedOption[] } {
  const base = runOption(keep, terms, marketValue);
  return {
    keep: base,
    options: options.map((o) => {
      const r = runOption(o, terms, marketValue);
      return {
        ...r,
        netCashChange: r.netCash - base.netCash,
        npvChange: r.npv === null || base.npv === null ? null : r.npv - base.npv,
        paybackMonths: payback(o, keep, terms.horizonYears),
      };
    }),
  };
}
