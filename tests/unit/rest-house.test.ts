import { describe, expect, it } from "vitest";
import { suggestColumns } from "@/lib/import/fields";
import { buildPlan } from "@/lib/import/plan";
import { headersOf } from "@/lib/import/read";
import { createAssetSchema, unitSchema } from "@/lib/register/schemas";

/**
 * Rest house (decided 16 December 2026): its own type with a market value,
 * let as a whole through one built-in unit, no units added, no fee yet.
 */

function plan(rows: (string | null)[][]) {
  const columns = suggestColumns(headersOf(rows, 0));
  return buildPlan(rows, {
    headerRow: 0,
    columns,
    existingCodes: new Set(),
    defaultCity: "riyadh",
    owners: [],
  });
}

const HEADERS = [
  "اسم المالك",
  "كود الأصل",
  "النوع",
  "القيمة السوقية",
  "رقم الوحدة",
  "حالة الإشغال",
  "شاغرة منذ",
];

describe("rest house in the register form", () => {
  it("accepts a rest house with its market value", () => {
    const parsed = createAssetSchema.safeParse({
      type: "REST_HOUSE",
      ownerId: "o1",
      city: "riyadh",
      code: "RH-1",
      marketValue: "2750000",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({ type: "REST_HOUSE", marketValue: "2750000" });
  });

  it("does not take building fields", () => {
    const parsed = createAssetSchema.safeParse({
      type: "REST_HOUSE",
      ownerId: "o1",
      city: "riyadh",
      code: "RH-1",
      floors: "3",
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty("floors");
  });

  it("knows the whole-property unit type", () => {
    const parsed = unitSchema.safeParse({
      assetId: "a1",
      code: "1",
      type: "WHOLE_PROPERTY",
      occupancy: "OCCUPIED",
    });
    expect(parsed.success).toBe(true);
  });
});

describe("rest house in the import", () => {
  it("reads the word and the value", () => {
    const p = plan([HEADERS, ["مالك تجريبي", "RH-1", "استراحة", "3500000", null, null, null]]);
    expect(p.rows[0].status).toBe("accepted");
    expect(p.assets[0].asset).toMatchObject({ type: "REST_HOUSE", marketValue: "3500000" });
    expect(p.assets[0].units).toEqual([]);
  });

  it("puts the row's occupancy on the built-in unit", () => {
    const p = plan([
      HEADERS,
      ["مالك تجريبي", "RH-2", "استراحه", "3500000", null, "شاغرة", "2026-05-01"],
    ]);
    expect(p.rows[0].status).toBe("accepted");
    expect(p.assets[0].units).toEqual([
      {
        row: 2,
        code: "1",
        type: "WHOLE_PROPERTY",
        areaSqm: null,
        occupancy: "VACANT",
        vacancyStartDate: "2026-05-01",
      },
    ]);
  });

  it("rejects a unit number on a rest house row", () => {
    const p = plan([HEADERS, ["مالك تجريبي", "RH-3", "استراحة", "3500000", "A1", "مؤجرة", null]]);
    expect(p.rows[0]).toMatchObject({
      status: "rejected",
      issues: [{ field: "unitCode", message: "restHouseNoUnits" }],
    });
  });

  it("rejects a second unit row under a rest house", () => {
    const p = plan([
      HEADERS,
      ["مالك تجريبي", "RH-4", "استراحة", "3500000", null, "مؤجرة", null],
      [null, null, null, null, "2", "مؤجرة", null],
    ]);
    expect(p.rows.map((r) => r.status)).toEqual(["accepted", "rejected"]);
    expect(p.rows[1].issues[0]).toMatchObject({ message: "restHouseNoUnits" });
  });
});
