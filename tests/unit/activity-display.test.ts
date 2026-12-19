import { describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";

vi.mock("server-only", () => ({}));
const { fieldLabel, fieldValue, referencedIds } = await import("@/lib/review/display");
const { stampFormatter } = await import("@/lib/review/names");

/** A tiny stand-in for next-intl's translator over the Arabic messages. */
function lookup(key: string): unknown {
  return key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], ar);
}
const t = Object.assign((key: string) => String(lookup(key) ?? key), {
  has: (key: string) => typeof lookup(key) === "string",
});
const names = {
  owners: new Map(),
  agents: new Map(),
  users: new Map([["u1", "سارة"]]),
  refs: new Map([["c1", "مؤسسة التبريد"]]),
  dateTime: (d: Date) => d.toISOString(),
  locale: "ar",
};

describe("activity log labels and values", () => {
  it("uses each record's own form labels", () => {
    expect(fieldLabel(t, "MaintenanceRequest", "acceptedAt")).toBe(t("maintenance.acceptedOn"));
    expect(fieldLabel(t, "CaseContact", "type")).toBe(t("cases.contactType"));
    expect(fieldLabel(t, "ComplianceDocument", "documentTypeId")).toBe(t("compliance.type"));
    expect(fieldLabel(t, "Expense", "amount")).toBe(t("expenses.amount"));
    expect(fieldLabel(t, "ArrearsCase", "openedById")).toBe("فتحه");
  });

  it("shows amounts with the currency symbol and Western digits", () => {
    expect(fieldValue(t, names, "Lease", "annualRent", "52000")).toBe("52,000.00 ر.س");
    expect(fieldValue(t, names, "Expense", "amount", "1250.5")).toBe("1,250.50 ر.س");
  });

  it("names contractors, users and enum values instead of showing ids", () => {
    expect(fieldValue(t, names, "MaintenanceRequest", "contractorId", "c1")).toBe("مؤسسة التبريد");
    expect(fieldValue(t, names, "MaintenanceRequest", "acceptedById", "u1")).toBe("سارة");
    expect(fieldValue(t, names, "MaintenanceRequest", "status", "SENT")).toBe(
      t("maintenance.statuses.SENT"),
    );
    expect(fieldValue(t, names, "ArrearsCase", "stage", "NOTICE")).toBe(t("cases.stages.NOTICE"));
    expect(fieldValue(t, names, "CaseContact", "type", "CALL")).toBe(t("cases.contactTypes.CALL"));
    expect(fieldValue(t, names, "Expense", "type", "UTILITIES")).toBe(
      t("expenses.types.UTILITIES"),
    );
    expect(fieldValue(t, names, "MaintenanceRequest", "contractorId", "unknown")).toBe("—");
  });

  it("keeps masked personal fields masked", () => {
    expect(fieldValue(t, names, "MaintenanceRequest", "tenantPhone", "[hidden, changed]")).toBe(
      t("review.hiddenChanged"),
    );
  });

  it("collects contractor, job type and document type ids for one lookup", () => {
    const ids = referencedIds([
      { fields: [{ field: "contractorId", before: null, after: "c1" }] },
      { fields: [{ field: "documentTypeId", before: "d1", after: "d2" }] },
    ]);
    expect([...ids.refs]).toEqual(["c1", "d1", "d2"]);
  });

  it("stamps entries in Riyadh time", () => {
    expect(stampFormatter()(new Date("2026-12-19T11:05:00Z"))).toBe("2026-12-19 14:05");
    expect(stampFormatter()(new Date("2026-12-19T22:30:00Z"))).toBe("2026-12-20 01:30");
  });
});
