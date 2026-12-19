import { describe, expect, it } from "vitest";
import {
  byShare,
  formDefaults,
  parseScenarioForm,
  readPlans,
  toInput,
  type Baseline,
  type ScenarioFields,
} from "@/lib/scenarios/plan";
import { runOption, type OptionInput } from "@/lib/scenarios/calc";

const feeOf = (i: OptionInput) => (i.kind === "sell" ? null : i.fee);

/**
 * After-pilot item 7 step 2: from what the manager saves to the calculation.
 * Figures in halalas; invented data.
 */

const base = (over: Partial<Baseline> = {}): Baseline => ({
  units: [
    { unitId: "u1", code: "1", currentRent: 6_000_000 },
    { unitId: "u2", code: "2", currentRent: null },
  ],
  expenses12: 1_000_000,
  fee: { kind: "none", annual: 0 },
  marketValue: 100_000_000,
  ...over,
});

const fields = (over: Partial<ScenarioFields>): ScenarioFields => ({
  kind: "LEASE",
  rentGrowthPercent: "0",
  annualExpenses: null,
  worksCost: null,
  worksMonths: null,
  salePrice: null,
  sellingCosts: null,
  unitPlans: null,
  ...over,
});

describe("starting point from the records", () => {
  it("lets the leased unit from month 1 at today's rent and leaves the vacant one empty", () => {
    expect(toInput(null, base())).toEqual({
      kind: "keep",
      units: [
        { annualRent: 6_000_000, fromMonth: 1 },
        { annualRent: 0, fromMonth: null },
      ],
      annualExpenses: 1_000_000,
      fee: { annual: 0, stopsFromMonth: null },
      rentGrowthPercent: 0,
    });
  });

  it("uses the manager's changes to the starting point", () => {
    const keep = fields({
      kind: "KEEP",
      annualExpenses: "15000",
      rentGrowthPercent: "2.5",
      unitPlans: [{ unitId: "u1", annualRent: "55000", fromMonth: 1 }],
    });
    const input = toInput(keep, base());
    expect(input).toMatchObject({
      kind: "keep",
      annualExpenses: 1_500_000,
      rentGrowthPercent: 2.5,
      units: [
        { annualRent: 5_500_000, fromMonth: 1 },
        { annualRent: 0, fromMonth: null },
      ],
    });
  });
});

describe("options", () => {
  it("start from the changed starting point; the rent increase is their own", () => {
    const keep = fields({ kind: "KEEP", annualExpenses: "15000", rentGrowthPercent: "2" });
    const lease = fields({
      kind: "LEASE",
      unitPlans: [{ unitId: "u2", annualRent: "40000", fromMonth: 4 }],
    });
    expect(toInput(lease, base(), keep)).toMatchObject({
      kind: "lease",
      annualExpenses: 1_500_000,
      rentGrowthPercent: 0,
      units: [
        { annualRent: 6_000_000, fromMonth: 1 },
        { annualRent: 4_000_000, fromMonth: 4 },
      ],
    });
  });

  it("renovate carries the works cost and months", () => {
    const r = fields({ kind: "RENOVATE", worksCost: "250000", worksMonths: 6 });
    expect(toInput(r, base())).toMatchObject({
      kind: "renovate",
      worksCost: 25_000_000,
      worksMonths: 6,
    });
  });

  it("a sale starts from the market value when no price is given", () => {
    expect(toInput(fields({ kind: "SELL" }), base())).toEqual({
      kind: "sell",
      salePrice: 100_000_000,
      sellingCosts: 0,
    });
    expect(
      toInput(fields({ kind: "SELL", salePrice: "1200000", sellingCosts: "30000" }), base()),
    ).toEqual({ kind: "sell", salePrice: 120_000_000, sellingCosts: 3_000_000 });
  });
});

describe("fees", () => {
  const vacant = base({
    units: [
      { unitId: "u1", code: "1", currentRent: null },
      { unitId: "u2", code: "2", currentRent: null },
    ],
    fee: { kind: "vacant", annual: 2_500_000 },
  });

  it("the vacant fee runs on while nothing is let", () => {
    expect(feeOf(toInput(null, vacant))).toEqual({ annual: 2_500_000, stopsFromMonth: null });
  });

  it("the vacant fee stops from the first month any unit earns rent", () => {
    const lease = fields({
      unitPlans: [
        { unitId: "u1", annualRent: "30000", fromMonth: 9 },
        { unitId: "u2", annualRent: "30000", fromMonth: 4 },
      ],
    });
    expect(feeOf(toInput(lease, vacant))).toEqual({ annual: 2_500_000, stopsFromMonth: 4 });
  });

  it("during works no unit earns rent, so the fee runs until the works end", () => {
    const renovate = fields({
      kind: "RENOVATE",
      worksCost: "100000",
      worksMonths: 6,
      unitPlans: [{ unitId: "u1", annualRent: "30000", fromMonth: 1 }],
    });
    expect(feeOf(toInput(renovate, vacant))).toEqual({ annual: 2_500_000, stopsFromMonth: 7 });
  });

  it("the white land fee never stops; a co-owned plot with the rule pending has none", () => {
    const land = base({ units: [], fee: { kind: "land", annual: 1_000_000 } });
    expect(feeOf(toInput(fields({}), land))).toEqual({ annual: 1_000_000, stopsFromMonth: null });
    const pending = base({ units: [], fee: { kind: "pending", annual: 0 } });
    expect(feeOf(toInput(null, pending))).toEqual({ annual: 0, stopsFromMonth: null });
  });
});

describe("saved unit plans", () => {
  it("keep only well-formed rows for units of the property", () => {
    const plans = readPlans(
      [
        { unitId: "u1", annualRent: "100.50", fromMonth: 2 },
        { unitId: "u1", annualRent: "999", fromMonth: 1 },
        { unitId: "other", annualRent: "100", fromMonth: 1 },
        { unitId: "u2", annualRent: "abc", fromMonth: 1 },
        { unitId: "u2", annualRent: "10", fromMonth: 0 },
        "junk",
      ],
      ["u1", "u2"],
    );
    expect([...plans]).toEqual([["u1", { annualRent: 10_050, fromMonth: 2 }]]);
    expect(readPlans({ not: "an array" }, ["u1"]).size).toBe(0);
  });
});

describe("the scenario form", () => {
  const ids = ["u1", "u2"];

  it("reads a lease option", () => {
    const r = parseScenarioForm(
      {
        name: " Better rents ",
        rentGrowthPercent: "3",
        annualExpenses: "",
        unit_0: "u1",
        rent_0: "65000",
        from_0: "1",
        unit_1: "u2",
        rent_1: "",
        from_1: "",
      },
      "LEASE",
      ids,
    );
    expect(r).toEqual({
      data: {
        kind: "LEASE",
        name: "Better rents",
        note: null,
        rentGrowthPercent: "3",
        annualExpenses: null,
        worksCost: null,
        worksMonths: null,
        salePrice: null,
        sellingCosts: null,
        unitPlans: [
          { unitId: "u1", annualRent: "65000", fromMonth: 1 },
          { unitId: "u2", annualRent: "0", fromMonth: null },
        ],
      },
    });
  });

  it("names each mistake", () => {
    const r = parseScenarioForm(
      {
        name: "",
        rentGrowthPercent: "120",
        annualExpenses: "1,000",
        unit_0: "u1",
        rent_0: "5000",
        from_0: "",
        unit_1: "u2",
        rent_1: "5000",
        from_1: "0",
        worksCost: "",
        worksMonths: "400",
      },
      "RENOVATE",
      ids,
    );
    expect(r).toEqual({
      errors: {
        name: "required",
        rentGrowthPercent: "percent",
        annualExpenses: "money",
        from_0: "required",
        from_1: "monthNumber",
        worksCost: "required",
        worksMonths: "worksMonths",
      },
    });
  });

  it("refuses a unit of another property", () => {
    const r = parseScenarioForm(
      { name: "x", unit_0: "elsewhere", rent_0: "1", from_0: "1" },
      "LEASE",
      ids,
    );
    expect(r).toEqual({ errors: { _form: "notFound" } });
  });

  it("a sale needs a price; the starting point needs no name", () => {
    expect(parseScenarioForm({ name: "Sell" }, "SELL", ids)).toEqual({
      errors: { salePrice: "required" },
    });
    const keep = parseScenarioForm(
      { name: "ignored", unit_0: "u1", rent_0: "1", from_0: "1" },
      "KEEP",
      ids,
    );
    expect("data" in keep && keep.data.name).toBe("");
  });
});

describe("form starting values", () => {
  it("a new option shows today's rents; a sale shows the market value", () => {
    const v = formDefaults("LEASE", base(), null, null);
    expect(v).toMatchObject({
      unit_0: "u1",
      rent_0: "60000.00",
      from_0: "1",
      unit_1: "u2",
      rent_1: "",
      from_1: "",
      rentGrowthPercent: "0",
      annualExpenses: "",
    });
    expect(formDefaults("SELL", base(), null, null)).toMatchObject({ salePrice: "1000000.00" });
  });
});

describe("by share", () => {
  it("splits the money and keeps the yield", () => {
    const r = runOption(
      toInput(null, base()),
      { horizonYears: 1, discountRatePercent: null },
      base().marketValue,
    );
    const half = byShare(r, (h) => Math.floor(h / 2));
    expect(half.netCash).toBe(Math.floor(r.netCash / 2));
    expect(half.years[1].rent).toBe(3_000_000);
    expect(half.yieldOnValue).toBe(r.yieldOnValue);
  });
});
