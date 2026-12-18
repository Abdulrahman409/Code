import { describe, expect, it } from "vitest";
import {
  compareAlerts,
  documentState,
  findMissing,
  holdingKey,
  isRequired,
  type TypeRule,
} from "@/lib/compliance/rules";

const expiring = { expires: true, leadDays: 30 };

describe("document state", () => {
  it("is valid through the expiry day and expired from the next day", () => {
    expect(documentState(expiring, "2027-03-31", "2027-03-31")).toEqual({
      state: "DUE_SOON",
      daysLeft: 0,
    });
    expect(documentState(expiring, "2027-03-31", "2027-04-01")).toEqual({
      state: "EXPIRED",
      daysLeft: -1,
    });
  });

  it("is due soon within the lead days and valid before them", () => {
    expect(documentState(expiring, "2027-03-31", "2027-03-01").state).toBe("DUE_SOON");
    expect(documentState(expiring, "2027-03-31", "2027-02-28")).toEqual({
      state: "VALID",
      daysLeft: 31,
    });
  });

  it("uses each type's own lead days", () => {
    expect(documentState({ expires: true, leadDays: 90 }, "2027-03-31", "2027-01-15").state).toBe(
      "DUE_SOON",
    );
    expect(documentState({ expires: true, leadDays: 0 }, "2027-03-31", "2027-03-30").state).toBe(
      "VALID",
    );
  });

  it("never alerts for a type without expiry", () => {
    expect(documentState({ expires: false, leadDays: 30 }, null, "2027-03-31")).toEqual({
      state: "VALID",
      daysLeft: null,
    });
    expect(documentState({ expires: false, leadDays: 30 }, "2020-01-01", "2027-03-31").state).toBe(
      "VALID",
    );
  });

  it("asks for a date when an expiring type has none", () => {
    expect(documentState(expiring, null, "2027-03-31")).toEqual({
      state: "DUE_SOON",
      daysLeft: null,
    });
  });
});

const civil: TypeRule = {
  id: "civil",
  level: "PROPERTY",
  expires: true,
  leadDays: 90,
  requiredAssetTypes: ["BUILDING", "WAREHOUSE"],
  requiredUnitTypes: [],
  active: true,
};
const balady: TypeRule = {
  id: "balady",
  level: "UNIT",
  expires: true,
  leadDays: 60,
  requiredAssetTypes: [],
  requiredUnitTypes: ["SHOP"],
  active: true,
};

describe("required documents", () => {
  it("follows the type's property or unit types", () => {
    expect(isRequired(civil, { assetType: "BUILDING" })).toBe(true);
    expect(isRequired(civil, { assetType: "LAND" })).toBe(false);
    expect(isRequired(civil, { unitType: "SHOP" })).toBe(false);
    expect(isRequired(balady, { unitType: "SHOP" })).toBe(true);
    expect(isRequired(balady, { unitType: "APARTMENT" })).toBe(false);
    expect(isRequired(balady, { assetType: "BUILDING" })).toBe(false);
  });

  it("does not require a type that is switched off", () => {
    expect(isRequired({ ...civil, active: false }, { assetType: "BUILDING" })).toBe(false);
  });
});

describe("missing documents", () => {
  const assets = [
    {
      id: "bld",
      type: "BUILDING",
      approved: true,
      units: [
        { id: "shop1", type: "SHOP" },
        { id: "shop2", type: "SHOP" },
        { id: "flat", type: "APARTMENT" },
      ],
    },
    { id: "land", type: "LAND", approved: true, units: [] },
    { id: "draft", type: "WAREHOUSE", approved: false, units: [] },
  ];

  it("lists each required property and unit with no current record", () => {
    expect(findMissing([civil, balady], assets, new Set())).toEqual([
      { typeId: "civil", assetId: "bld", unitId: null },
      { typeId: "balady", assetId: "bld", unitId: "shop1" },
      { typeId: "balady", assetId: "bld", unitId: "shop2" },
    ]);
  });

  it("drops what is held, and skips properties not yet approved", () => {
    const held = new Set([holdingKey("civil", "bld", null), holdingKey("balady", "bld", "shop1")]);
    expect(findMissing([civil, balady], assets, held)).toEqual([
      { typeId: "balady", assetId: "bld", unitId: "shop2" },
    ]);
  });
});

describe("worst first", () => {
  it("puts expired (longest overdue first), then missing, then due soon (soonest first)", () => {
    const list = [
      { id: "due20", kind: "DUE_SOON" as const, daysLeft: 20 },
      { id: "missing", kind: "MISSING" as const, daysLeft: null },
      { id: "exp1", kind: "EXPIRED" as const, daysLeft: -1 },
      { id: "due3", kind: "DUE_SOON" as const, daysLeft: 3 },
      { id: "exp40", kind: "EXPIRED" as const, daysLeft: -40 },
      { id: "noDate", kind: "DUE_SOON" as const, daysLeft: null },
    ];
    expect(list.sort(compareAlerts).map((a) => a.id)).toEqual([
      "exp40",
      "exp1",
      "missing",
      "noDate",
      "due3",
      "due20",
    ]);
  });
});
