import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UserContext } from "@/lib/authz/types";
import { rootDb } from "@/lib/db/client";
import { getScopedDb } from "@/lib/db/scoped";
import { feeParameterHistory, saveFeeParameter } from "@/lib/fees/parameters";

/**
 * Phase 7 step 1: fee parameters are stored per organization with an
 * effective date. A new date adds a value; the same date corrects it; every
 * change is in the audit log; another organization never sees them.
 * Uses priority category 77 so the seeded values are left alone.
 */

let adminA: UserContext;
let adminB: UserContext;

async function contextFor(prefix: string, org: "a" | "b"): Promise<UserContext> {
  const u = await rootDb.user.findUniqueOrThrow({
    where: { email: `${prefix}.${org}@example.test` },
  });
  return {
    userId: u.id,
    organizationId: u.organizationId,
    role: u.role,
    ownerId: u.ownerId,
    agentId: u.agentId,
  };
}

const clean = () => rootDb.feeParameter.deleteMany({ where: { priorityCategory: 77 } });

beforeAll(async () => {
  adminA = await contextFor("admin", "a");
  adminB = await contextFor("admin", "b");
  await clean();
});
afterAll(clean);

const rate = (value: string, effectiveFrom: string, note: string | null = null) => ({
  key: "WHITE_LAND_RATE" as const,
  city: "riyadh",
  priorityCategory: 77,
  value,
  effectiveFrom,
  note,
});

describe("saving fee parameters", () => {
  it("keeps the same rate on the same date apart for two cities (item 13)", async () => {
    const db = getScopedDb(adminA);
    const on = "2098-01-01";
    await saveFeeParameter(db, adminA.organizationId, { ...rate("4", on), city: "riyadh" });
    await saveFeeParameter(db, adminA.organizationId, { ...rate("6", on), city: "jeddah" });
    const rows = (await feeParameterHistory(db)).filter(
      (r) => r.priorityCategory === 77 && r.effectiveFrom === on,
    );
    expect(rows.map((r) => [r.city, Number(r.value)]).sort()).toEqual([
      ["jeddah", 6],
      ["riyadh", 4],
    ]);
    await clean();
  });

  it("adds a value for a new date and corrects the value for the same date", async () => {
    const db = getScopedDb(adminA);
    await saveFeeParameter(db, adminA.organizationId, rate("4", "2026-01-01"));
    await saveFeeParameter(db, adminA.organizationId, rate("3", "2026-07-01"));
    await saveFeeParameter(db, adminA.organizationId, rate("3.5", "2026-07-01", "corrected"));

    const mine = (await feeParameterHistory(db)).filter((r) => r.priorityCategory === 77);
    expect(mine.map((r) => [r.effectiveFrom, Number(r.value), r.note])).toEqual([
      ["2026-07-01", 3.5, "corrected"],
      ["2026-01-01", 4, null],
    ]);

    const ids = mine.map((r) => r.id);
    const audit = await rootDb.auditLog.findMany({
      where: { entity: "FeeParameter", entityId: { in: ids } },
      select: { action: true },
    });
    expect(audit.map((a) => a.action).sort()).toEqual(["CREATE", "CREATE", "UPDATE"]);
  });

  it("marks the vacant fee rate as an estimate and keeps no category on other keys", async () => {
    const db = getScopedDb(adminA);
    await saveFeeParameter(db, adminA.organizationId, {
      key: "VACANT_FEE_RATE",
      city: "riyadh",
      priorityCategory: 77,
      value: "2",
      effectiveFrom: "2099-01-01",
      note: null,
    });
    const row = await rootDb.feeParameter.findFirstOrThrow({
      where: {
        organizationId: adminA.organizationId,
        key: "VACANT_FEE_RATE",
        effectiveFrom: new Date("2099-01-01"),
      },
    });
    expect(row.isEstimate).toBe(true);
    expect(row.priorityCategory).toBeNull();
    await rootDb.feeParameter.delete({ where: { id: row.id } });
  });

  it("another organization neither sees nor changes them", async () => {
    const dbB = getScopedDb(adminB);
    expect((await feeParameterHistory(dbB)).some((r) => r.priorityCategory === 77)).toBe(false);

    await saveFeeParameter(dbB, adminB.organizationId, rate("9", "2026-07-01"));
    const a = await rootDb.feeParameter.findFirstOrThrow({
      where: {
        organizationId: adminA.organizationId,
        priorityCategory: 77,
        effectiveFrom: new Date("2026-07-01"),
      },
    });
    expect(Number(a.value)).toBe(3.5);
    const b = await rootDb.feeParameter.count({
      where: { organizationId: adminB.organizationId, priorityCategory: 77 },
    });
    expect(b).toBe(1);
  });
});
