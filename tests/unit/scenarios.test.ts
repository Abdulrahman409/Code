import { describe, expect, it } from "vitest";
import { compareOptions, runOption, type OptionInput } from "@/lib/scenarios/calc";
import {
  scenarioSettingStanding,
  scenarioSettingsInForce,
  scenarioTerms,
  type ScenarioSettingRow,
} from "@/lib/scenarios/settings";

/**
 * Every figure worked by hand. A building with three units, worth
 * 2,000,000 SAR, 12,000 SAR of expenses a year, over 5 years at 8%.
 * Two units let at 60,000 SAR a year each; one vacant.
 * 8% present value of 1 a year for 5 years: 3.99271004.
 */

const SAR = 100;
const VALUE = 2_000_000 * SAR;
const TERMS = { horizonYears: 5, discountRatePercent: 8 };
const noFee = { annual: 0, stopsFromMonth: null };
const keep: OptionInput & { kind: "keep" } = {
  kind: "keep",
  units: [
    { annualRent: 60_000 * SAR, fromMonth: 1 },
    { annualRent: 60_000 * SAR, fromMonth: 1 },
    { annualRent: 0, fromMonth: null },
  ],
  annualExpenses: 12_000 * SAR,
  fee: noFee,
  rentGrowthPercent: 0,
};

describe("keep as it is", () => {
  const r = runOption(keep, TERMS, VALUE);

  it("earns 108,000 SAR a year: 120,000 rent less 12,000 expenses", () => {
    expect(r.years.map((y) => y.cash)).toEqual([0, ...Array(5).fill(108_000 * SAR)]);
    expect(r.netCash).toBe(540_000 * SAR);
  });

  it("present value 108,000 x 3.99271004 = 431,212.68 SAR", () => {
    expect(r.npv).toBe(43_121_268);
  });

  it("yield 108,000 over 2,000,000 = 5.4%", () => {
    expect(r.yieldOnValue).toBeCloseTo(5.4, 10);
  });
});

describe("the three options against keep as it is", () => {
  const lease: OptionInput = {
    ...keep,
    kind: "lease",
    // The vacant unit let at 48,000 SAR from month 4: 9 months in year 1.
    units: [...keep.units.slice(0, 2), { annualRent: 48_000 * SAR, fromMonth: 4 }],
  };
  const renovate: OptionInput = {
    ...keep,
    kind: "renovate",
    worksCost: 300_000 * SAR,
    worksMonths: 6,
    // After six months of works, all three units at 70,000 SAR.
    units: [1, 2, 3].map(() => ({ annualRent: 70_000 * SAR, fromMonth: 1 })),
  };
  const sell: OptionInput = {
    kind: "sell",
    salePrice: 2_100_000 * SAR,
    sellingCosts: 52_500 * SAR,
  };
  const { keep: base, options } = compareOptions(keep, [lease, renovate, sell], TERMS, VALUE);
  const [l, v, s] = options;

  it("lease better: 144,000 in year 1, then 156,000 a year", () => {
    expect(l.years.map((y) => y.cash / SAR)).toEqual([
      0, 144_000, 156_000, 156_000, 156_000, 156_000,
    ]);
    expect(l.netCash).toBe(768_000 * SAR);
    expect(l.netCashChange).toBe(228_000 * SAR);
    expect(l.npv).toBe(61_175_165);
    expect(l.npvChange).toBe(18_053_897);
    // No cost, so no payback. Yield (168,000 - 12,000) / 2,000,000 = 7.8%.
    expect(l.paybackMonths).toBeNull();
    expect(l.yieldOnValue).toBeCloseTo(7.8, 10);
  });

  it("renovate: 300,000 now, 93,000 in year 1, then 198,000 a year", () => {
    // Year 1: 6 months of 210,000 = 105,000 rent, less 12,000 expenses.
    expect(v.years.map((y) => y.cash / SAR)).toEqual([
      -300_000, 93_000, 198_000, 198_000, 198_000, 198_000,
    ]);
    expect(v.netCash).toBe(585_000 * SAR);
    expect(v.netCashChange).toBe(45_000 * SAR);
    // More cash over 5 years, but less in present value: the cost comes first.
    expect(v.npv).toBe(39_333_437);
    expect(v.npvChange).toBe(-3_787_831);
    expect(v.yieldOnValue).toBeCloseTo(9.9, 10);
  });

  it("renovate pays back in 54 months", () => {
    // Against keep: -10,000 a month in the 6 works months (-60,000), then
    // +7,500 a month (17,500 rent less 1,000 expenses, against 9,000).
    // 300,000 + 60,000 = 360,000; 360,000 / 7,500 = 48 months after month 6.
    expect(v.paybackMonths).toBe(54);
  });

  it("sell: 2,100,000 less 52,500 now, then nothing", () => {
    expect(s.years.map((y) => y.cash / SAR)).toEqual([2_047_500, 0, 0, 0, 0, 0]);
    expect(s.npv).toBe(204_750_000);
    expect(s.netCashChange).toBe(1_507_500 * SAR);
    expect(s.npvChange).toBe(204_750_000 - base.npv!);
    expect(s.npvChange).toBe(161_628_732);
    expect(s.yieldOnValue).toBeNull();
    expect(s.paybackMonths).toBeNull();
  });
});

describe("fees, growth and edge cases", () => {
  it("a vacant property fee of 20,000 SAR stops when the building is let from month 4", () => {
    const fee = { annual: 20_000 * SAR, stopsFromMonth: 4 };
    const r = runOption({ ...keep, kind: "lease", fee }, TERMS, VALUE);
    // 3 months of fee in year 1: 5,000 SAR; none after. No fee in the settled yield.
    expect(r.years.map((y) => y.fee / SAR)).toEqual([0, 5_000, 0, 0, 0, 0]);
    expect(r.settledNet).toBe(108_000 * SAR);
    const kept = runOption(
      { ...keep, fee: { annual: 20_000 * SAR, stopsFromMonth: null } },
      TERMS,
      VALUE,
    );
    expect(kept.years.slice(1).every((y) => y.fee === 20_000 * SAR)).toBe(true);
    expect(kept.settledNet).toBe(88_000 * SAR);
  });

  it("rents rise 5% a year from year 2", () => {
    const one: OptionInput = {
      kind: "keep",
      units: [{ annualRent: 100_000 * SAR, fromMonth: 1 }],
      annualExpenses: 0,
      fee: noFee,
      rentGrowthPercent: 5,
    };
    const r = runOption(one, { horizonYears: 3, discountRatePercent: 8 }, null);
    expect(r.years.map((y) => y.rent / SAR)).toEqual([0, 100_000, 105_000, 110_250]);
    expect(r.yieldOnValue).toBeNull();
  });

  it("rent is counted a twelfth a month and rounded each year to the halala", () => {
    // 100.00 SAR a year for 1 month = 8.333... SAR -> 8.33 SAR (833 halalas).
    const r = runOption(
      { ...keep, units: [{ annualRent: 10_000, fromMonth: 12 }], annualExpenses: 0 },
      { horizonYears: 1, discountRatePercent: null },
      VALUE,
    );
    expect(r.years[1].rent).toBe(833);
    expect(r.npv).toBeNull();
  });

  it("a payback past the horizon is none", () => {
    const slow: OptionInput = {
      ...keep,
      kind: "renovate",
      worksCost: 10_000_000 * SAR,
      worksMonths: 0,
    };
    const { options } = compareOptions(keep, [slow], TERMS, VALUE);
    expect(options[0].paybackMonths).toBeNull();
  });
});

describe("scenario settings in force", () => {
  const row = (id: string, key: ScenarioSettingRow["key"], value: string, from: string) => ({
    id,
    key,
    value,
    effectiveFrom: from,
    note: null,
  });
  const rows = [
    row("a", "DISCOUNT_RATE_PERCENT", "8", "2026-01-01"),
    row("b", "DISCOUNT_RATE_PERCENT", "9.5", "2027-01-01"),
    row("c", "HORIZON_YEARS", "5", "2026-01-01"),
  ];

  it("takes the latest value on or before the day", () => {
    expect(scenarioTerms(scenarioSettingsInForce(rows, "2026-12-19"))).toEqual({
      discountRatePercent: 8,
      horizonYears: 5,
    });
    expect(scenarioTerms(scenarioSettingsInForce(rows, "2027-01-01")).discountRatePercent).toBe(
      9.5,
    );
    expect(scenarioTerms([])).toEqual({ discountRatePercent: null, horizonYears: null });
    expect(rows.map(scenarioSettingStanding(rows, "2026-12-19"))).toEqual([
      "inForce",
      "upcoming",
      "inForce",
    ]);
  });
});
