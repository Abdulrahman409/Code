import { describe, expect, it } from "vitest";
import {
  buildStatementPlan,
  missingStatementFields,
  suggestStatementColumns,
  type KnownBooking,
  type StatementContext,
} from "@/lib/shortterm/statement";

// Invented property codes, references and amounts; no guest data.
const HEADERS = [
  "رمز العقار",
  "رقم الوحدة",
  "المنصة",
  "رقم الحجز",
  "اسم الضيف",
  "تاريخ الدخول",
  "تاريخ الخروج",
  "عدد الليالي",
  "المبلغ الإجمالي",
  "عمولة المنصة",
  "الحالة",
];

const units: StatementContext["units"] = [
  // Building with two short-term apartments from 1 January 2027 and a leased one.
  {
    unitId: "u1",
    assetId: "b",
    assetCode: "A-BLD-9",
    unitCode: "1",
    periods: [{ startDate: "2027-01-01", endDate: null }],
  },
  {
    unitId: "u2",
    assetId: "b",
    assetCode: "A-BLD-9",
    unitCode: "2",
    periods: [{ startDate: "2027-01-01", endDate: "2027-03-01" }],
  },
  { unitId: "u3", assetId: "b", assetCode: "A-BLD-9", unitCode: "3", periods: [] },
  // A rest house: one unit, so the unit code may be left out.
  {
    unitId: "r1",
    assetId: "r",
    assetCode: "A-RST-9",
    unitCode: "WHOLE",
    periods: [{ startDate: "2026-12-01", endDate: null }],
  },
];

const savedBooking: KnownBooking = {
  id: "saved-1",
  unitId: "u1",
  platform: "Airbnb",
  reference: "HM-100",
  checkIn: "2027-01-05",
  checkOut: "2027-01-08",
  gross: 120000,
  commission: 18000,
  cancelled: false,
};

function plan(rows: (string | number | null)[][], extra: Partial<StatementContext> = {}) {
  const columns = suggestStatementColumns(HEADERS);
  return buildStatementPlan([HEADERS, ...rows], {
    headerRow: 0,
    columns,
    statuses: {},
    defaultPlatform: null,
    units,
    bookings: [savedBooking],
    ...extra,
  });
}

describe("columns", () => {
  it("suggests a field per known header and leaves the guest name unread", () => {
    const columns = suggestStatementColumns(HEADERS);
    expect(columns).toEqual({
      0: "assetCode",
      1: "unitCode",
      2: "platform",
      3: "reference",
      4: null,
      5: "checkIn",
      6: "checkOut",
      7: "nights",
      8: "gross",
      9: "commission",
      10: "status",
    });
  });

  it("prefers the organization's saved mapping", () => {
    const columns = suggestStatementColumns(["Listing", "Code"], {
      columns: { Listing: "assetCode", Code: "reference" },
      statuses: {},
    });
    expect(columns).toEqual({ 0: "assetCode", 1: "reference" });
  });

  it("needs check-out or nights, and a platform column or one platform for the file", () => {
    expect(missingStatementFields({ 0: "assetCode", 1: "reference", 2: "checkIn" }, null)).toEqual([
      "gross",
      "checkOut",
      "platform",
    ]);
    expect(
      missingStatementFields(
        { 0: "assetCode", 1: "reference", 2: "checkIn", 3: "nights", 4: "gross" },
        "Gathern",
      ),
    ).toEqual([]);
  });
});

describe("rows", () => {
  it("accepts new bookings, finds a rest house without a unit code, and reads nights", () => {
    const p = plan([
      [
        "A-BLD-9",
        "1",
        "Gathern",
        "G-1",
        "ضيف",
        "2027-01-10",
        "2027-01-13",
        3,
        "1,500.00",
        "225",
        "مؤكد",
      ],
      // Check-out worked out from nights; amounts with the riyal word; day-first dates.
      ["A-RST-9", null, "Booking", "B-7", null, "20/01/2027", null, 2, "2000 ريال", 300, null],
    ]);
    expect(p.counts).toEqual({ rows: 2, new: 2, replace: 0, unchanged: 0, rejected: 0 });
    expect(p.rows.map((r) => r.booking)).toEqual([
      {
        unitId: "u1",
        assetId: "b",
        platform: "Gathern",
        reference: "G-1",
        checkIn: "2027-01-10",
        checkOut: "2027-01-13",
        gross: 150000,
        commission: 22500,
        cancelled: false,
        replaces: null,
      },
      {
        unitId: "r1",
        assetId: "r",
        platform: "Booking",
        reference: "B-7",
        checkIn: "2027-01-20",
        checkOut: "2027-01-22",
        gross: 200000,
        commission: 30000,
        cancelled: false,
        replaces: null,
      },
    ]);
  });

  it("replaces a saved booking with the same platform and reference, and leaves an identical one", () => {
    const p = plan([
      // Same booking, platform written in lower case: nothing changed.
      ["A-BLD-9", "1", "airbnb", "HM-100", null, "2027-01-05", "2027-01-08", null, 1200, 180, null],
    ]);
    expect(p.rows[0].status).toBe("unchanged");
    expect(p.rows[0].booking?.platform).toBe("Airbnb");

    const changed = plan([
      // One more night: replaces the saved row, and does not clash with itself.
      ["A-BLD-9", "1", "Airbnb", "HM-100", null, "2027-01-05", "2027-01-09", null, 1600, 240, null],
    ]);
    expect(changed.rows[0]).toMatchObject({ status: "replace", booking: { replaces: "saved-1" } });
  });

  it("counts a cancelled booking and works out commission from the payout", () => {
    const columns = { ...suggestStatementColumns(HEADERS), 9: "payout" as const };
    const p = plan(
      [
        [
          "A-BLD-9",
          "2",
          "Gathern",
          "G-9",
          null,
          "2027-02-27",
          "2027-03-03",
          null,
          500,
          450,
          "ملغاة",
        ],
      ],
      { columns },
    );
    // Cancelled: only the check-in day must be short-term, even though check-out is after the period.
    expect(p.rows[0]).toMatchObject({
      status: "new",
      booking: { cancelled: true, gross: 50000, commission: 5000 },
    });
  });

  it("rejects each kind of problem with its reason", () => {
    const p = plan([
      ["A-XXX-1", "1", "Gathern", "G-2", null, "2027-01-10", "2027-01-12", null, 100, 0, null],
      ["A-BLD-9", null, "Gathern", "G-3", null, "2027-01-10", "2027-01-12", null, 100, 0, null],
      ["A-BLD-9", "3", "Gathern", "G-4", null, "2027-01-10", "2027-01-12", null, 100, 0, null],
      ["A-BLD-9", "2", "Gathern", "G-5", null, "2027-02-27", "2027-03-02", null, 100, 0, null],
      ["A-BLD-9", "1", "Gathern", "G-6", null, "2027-01-06", "2027-01-07", null, 100, 0, null],
      ["A-BLD-9", "1", "Gathern", "G-7", null, "2027-01-20", "2027-01-20", null, 100, 0, null],
      ["A-BLD-9", "1", "Gathern", "G-8", null, "2027-01-20", "2027-01-22", 3, 100, 0, null],
      ["A-BLD-9", "1", "Gathern", "G-10", null, "2027-01-24", "2027-01-25", null, "-50", 0, null],
      ["A-BLD-9", "1", "Gathern", "G-11", null, "2027-01-24", "2027-01-25", null, 100, 150, null],
      ["A-BLD-9", "1", "Gathern", "G-12", null, "2027-01-26", "2027-01-27", null, 100, 0, "معلق"],
      ["A-BLD-9", "1", null, "G-13", null, "31/02/2027", "2027-01-27", null, 100, 0, null],
    ]);
    expect(p.rows.map((r) => [r.row, r.issues.map((i) => `${i.field}:${i.message}`)])).toEqual([
      [2, ["assetCode:unitNotFound"]],
      [3, ["unitCode:unitRequired"]],
      [4, ["checkIn:notShortTerm"]],
      [5, ["checkIn:notShortTerm"]],
      [6, ["checkIn:overlapsBooking"]],
      [7, ["checkOut:checkOutBeforeIn"]],
      [8, ["nights:nightsMismatch"]],
      [9, ["gross:err.money"]],
      [10, ["commission:commissionAboveGross"]],
      [11, ["status:unknownStatus"]],
      [12, ["platform:err.required", "checkIn:err.date"]],
    ]);
    expect(p.rows[4].issues[0].value).toBe("HM-100");
    expect(p.unknownStatuses).toEqual(["معلق"]);
    expect(p.counts.rejected).toBe(11);
  });

  it("rejects a booking repeated in the file and one overlapping an earlier row", () => {
    const p = plan([
      ["A-BLD-9", "1", "Gathern", "G-20", null, "2027-02-01", "2027-02-04", null, 300, 0, null],
      ["A-BLD-9", "1", "Gathern", "G-20", null, "2027-02-10", "2027-02-11", null, 100, 0, null],
      ["A-BLD-9", "1", "Booking", "B-20", null, "2027-02-03", "2027-02-05", null, 200, 0, null],
    ]);
    expect(p.rows.map((r) => r.status)).toEqual(["new", "rejected", "rejected"]);
    expect(p.rows[1].issues[0].message).toBe("repeatedInFile");
    expect(p.rows[2].issues[0]).toMatchObject({ message: "overlapsBooking", value: "G-20" });
  });

  it("uses the platform chosen for the file, takes the user's status words and checks riyals", () => {
    const headers = [
      "رمز العقار",
      "رقم الوحدة",
      "رقم الحجز",
      "تاريخ الدخول",
      "عدد الليالي",
      "المبلغ الإجمالي",
      "الحالة",
      "العملة",
    ];
    const columns = suggestStatementColumns(headers);
    const p = buildStatementPlan(
      [
        headers,
        ["A-BLD-9", "1", "X-1", "2027-01-15", 2, 400, "معلق", "SAR"],
        ["A-BLD-9", "1", "X-2", "2027-01-17", 1, 200, null, "USD"],
        ["الإجمالي", null, null, null, null, 600, null, null],
      ],
      {
        headerRow: 0,
        columns,
        statuses: { معلق: "CANCELLED" },
        defaultPlatform: "Gathern",
        units,
        bookings: [],
      },
    );
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({
      status: "new",
      booking: { platform: "Gathern", cancelled: true, checkOut: "2027-01-17" },
    });
    expect(p.rows[1].issues).toEqual([{ field: "currency", message: "currency", value: "USD" }]);
  });

  it("converts a Hijri check-in date and reports it", () => {
    // 1 Rajab 1448 is 10 December 2026 (Umm al-Qura); the rest house is short-term from 1 December.
    const p = plan([
      ["A-RST-9", null, "Gathern", "G-30", null, "1448/07/01", null, 2, 400, 0, null],
    ]);
    expect(p.rows[0].booking).toMatchObject({ checkIn: "2026-12-10", checkOut: "2026-12-12" });
    expect(p.rows[0].converted).toEqual([
      { field: "checkIn", hijri: "1448/07/01", gregorian: "2026-12-10" },
    ]);
  });
});
