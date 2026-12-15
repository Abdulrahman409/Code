import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { AccessDeniedError, InputError, type UserContext } from "@/lib/authz/types";
import { rootDb } from "@/lib/db/client";
import { getScopedDb, MASKED, MASKED_CHANGED } from "@/lib/db/scoped";
import { ageArrears } from "@/lib/leases/arrears";
import { fromHalalas } from "@/lib/leases/money";
import { toLine, unitLeases } from "@/lib/leases/queries";
import { collectionSchema, leaseSchema } from "@/lib/leases/schemas";
import { recordCollection, saveLease } from "@/lib/leases/service";

/**
 * Lease rules against the real database (decided 15 December 2026).
 * Uses a unit added to warehouse A-WHS-001 so other tests' counts stay put.
 * The tenant name is invented test data.
 */

async function contextFor(role: Role, org: "a" | "b"): Promise<UserContext> {
  const prefix = { PORTFOLIO_MANAGER: "manager", AGENT: "agent", FINANCE: "finance" }[
    role as "PORTFOLIO_MANAGER"
  ];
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

let manager: UserContext;
let assetId: string;
let unitId: string;

const form = (fields: Record<string, string>) =>
  leaseSchema.parse({
    assetId,
    unitId,
    tenantName: "مستأجر تجريبي",
    startDate: "2025-01-01",
    endDate: "2025-12-31",
    annualRent: "48000",
    paymentFrequency: "QUARTERLY",
    ...fields,
  });

async function fieldErrors(work: Promise<unknown>) {
  try {
    await work;
  } catch (err) {
    if (err instanceof InputError) return err.fields;
    throw err;
  }
  throw new Error("expected an InputError");
}

async function schedule(leaseId: string) {
  const rows = await rootDb.payment.findMany({ where: { leaseId }, orderBy: { dueDate: "asc" } });
  return rows
    .map(toLine)
    .map((l) => [l.dueDate, fromHalalas(l.amountDue), fromHalalas(l.amountCollected)]);
}

beforeAll(async () => {
  manager = await contextFor("PORTFOLIO_MANAGER", "a");
  const asset = await rootDb.asset.findFirstOrThrow({ where: { code: "A-WHS-001" } });
  assetId = asset.id;
  const unit = await getScopedDb(manager).unit.create({
    data: { assetId, code: "T-LEASE-1", type: "SUB_WAREHOUSE", occupancy: "VACANT" } as never,
  });
  unitId = unit.id;
  await rootDb.asset.update({ where: { id: assetId }, data: { reviewStatus: "APPROVED" } });
});

afterAll(async () => {
  await rootDb.$disconnect();
});

describe("saving a lease", () => {
  let leaseId: string;

  it("creates the lease and its schedule, and sends the asset back to draft", async () => {
    const saved = await saveLease(getScopedDb(manager), manager, form({}));
    leaseId = saved.leaseId;
    // 48,000 / 4 = 12,000 a quarter.
    expect(await schedule(leaseId)).toEqual([
      ["2025-01-01", "12000.00", "0.00"],
      ["2025-04-01", "12000.00", "0.00"],
      ["2025-07-01", "12000.00", "0.00"],
      ["2025-10-01", "12000.00", "0.00"],
    ]);
    const asset = await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } });
    expect(asset.reviewStatus).toBe("DRAFT");
  });

  it("keeps the tenant name out of the audit log", async () => {
    const entry = await rootDb.auditLog.findFirstOrThrow({
      where: { entity: "Lease", entityId: leaseId, action: "CREATE" },
    });
    expect(JSON.stringify(entry.after)).not.toContain("مستأجر");
    expect((entry.after as Record<string, unknown>).tenantName).toBe(MASKED);
  });

  it("before any collection, a change rebuilds the schedule", async () => {
    await saveLease(
      getScopedDb(manager),
      manager,
      form({ leaseId, paymentFrequency: "SEMI_ANNUAL" }),
    );
    expect(await schedule(leaseId)).toEqual([
      ["2025-01-01", "24000.00", "0.00"],
      ["2025-07-01", "24000.00", "0.00"],
    ]);
    await saveLease(getScopedDb(manager), manager, form({ leaseId }));
    expect(await schedule(leaseId)).toHaveLength(4);
  });

  it("refuses a second lease that overlaps on the same unit", async () => {
    const errors = await fieldErrors(
      saveLease(
        getScopedDb(manager),
        manager,
        form({ startDate: "2025-12-31", endDate: "2026-06-30" }),
      ),
    );
    expect(errors).toEqual({ startDate: "leaseOverlap" });
  });

  it("collections add up, never pass the amount due, and keep the latest date", async () => {
    const db = getScopedDb(manager);
    const first = (await rootDb.payment.findFirstOrThrow({
      where: { leaseId },
      orderBy: { dueDate: "asc" },
    }))!;
    const collect = (amount: string, collectionDate: string) =>
      recordCollection(
        db,
        collectionSchema.parse({ paymentId: first.id, amount, collectionDate }),
        "2025-12-15",
      );
    await collect("5000", "2025-01-10");
    await collect("2000", "2025-01-05");
    expect(await fieldErrors(collect("5000.01", "2025-02-01"))).toEqual({ amount: "moreThanDue" });
    expect(await fieldErrors(collect("1", "2025-12-16"))).toEqual({
      collectionDate: "futureDate",
    });
    const row = await rootDb.payment.findUniqueOrThrow({ where: { id: first.id } });
    expect(String(row.amountCollected)).toBe("7000");
    expect(row.collectionDate?.toISOString().slice(0, 10)).toBe("2025-01-10");
  });

  it("a collection does not change the asset's review status", async () => {
    await rootDb.asset.update({ where: { id: assetId }, data: { reviewStatus: "APPROVED" } });
    const p = await rootDb.payment.findFirstOrThrow({
      where: { leaseId },
      orderBy: { dueDate: "desc" },
    });
    await recordCollection(
      getScopedDb(manager),
      collectionSchema.parse({ paymentId: p.id, amount: "100", collectionDate: "2025-10-02" }),
      "2025-12-15",
    );
    expect((await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } })).reviewStatus).toBe(
      "APPROVED",
    );
  });

  it("after a collection, rent, start and frequency are locked and the end cannot move later", async () => {
    const errors = await fieldErrors(
      saveLease(
        getScopedDb(manager),
        manager,
        form({
          leaseId,
          annualRent: "50000",
          startDate: "2025-01-02",
          paymentFrequency: "MONTHLY",
          endDate: "2026-01-31",
        }),
      ),
    );
    expect(errors).toEqual({
      annualRent: "lockedAfterCollection",
      startDate: "lockedAfterCollection",
      paymentFrequency: "lockedAfterCollection",
      endDate: "endOnlyEarlier",
    });
  });

  it("refuses an end date that would drop or cut a payment already collected on", async () => {
    // The 1 October payment has 100 collected; ending on 30 September drops it.
    const errors = await fieldErrors(
      saveLease(getScopedDb(manager), manager, form({ leaseId, endDate: "2025-09-30" })),
    );
    expect(errors).toEqual({ endDate: "beforeCollectedPayment" });
  });

  it("an earlier end shortens the last payment; the tenant name can be corrected", async () => {
    // Clear the 100 on the last payment so the lease can end on 15 November.
    const last = await rootDb.payment.findFirstOrThrow({
      where: { leaseId },
      orderBy: { dueDate: "desc" },
    });
    await rootDb.payment.update({
      where: { id: last.id },
      data: { amountCollected: "0", collectionDate: null },
    });
    await saveLease(
      getScopedDb(manager),
      manager,
      form({ leaseId, endDate: "2025-11-15", tenantName: "مستأجر مصحح" }),
    );
    // Last period 1 Oct to 15 Nov = 1 month + 15 of November's 30 days = 1.5 months.
    // 48,000 x 1.5 / 12 = 6,000.
    expect(await schedule(leaseId)).toEqual([
      ["2025-01-01", "12000.00", "7000.00"],
      ["2025-04-01", "12000.00", "0.00"],
      ["2025-07-01", "12000.00", "0.00"],
      ["2025-10-01", "6000.00", "0.00"],
    ]);
    const entry = await rootDb.auditLog.findFirstOrThrow({
      where: { entity: "Lease", entityId: leaseId, action: "UPDATE" },
      orderBy: { createdAt: "desc" },
    });
    expect((entry.after as Record<string, unknown>).tenantName).toBe(MASKED_CHANGED);
  });

  it("arrears on 15 December 2025 match the hand calculation", async () => {
    // Owed: Jan 12,000 - 7,000 = 5,000 (348 days, 91-365); Apr 12,000 (258 days, 91-365);
    // Jul 12,000 (167 days, 91-365); Oct 6,000 (75 days, up to 90). Total 35,000.
    const [view] = await unitLeases(getScopedDb(manager), unitId, "2025-12-15");
    expect(view.ageing).toEqual({
      upTo90: 600_000,
      upTo365: 2_900_000,
      over365: 0,
      total: 3_500_000,
    });
    expect(view.ageing).toEqual(ageArrears(view.lines, "2025-12-15"));
    expect(view.expiry).toBe("ended");
  });
});

describe("who may change leases", () => {
  it("an agent cannot reach a unit outside their assets, nor another organization", async () => {
    const agent = await contextFor("AGENT", "a");
    await expect(saveLease(getScopedDb(agent), agent, form({}))).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    const managerB = await contextFor("PORTFOLIO_MANAGER", "b");
    await expect(saveLease(getScopedDb(managerB), managerB, form({}))).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    const payment = await rootDb.payment.findFirstOrThrow({ where: { lease: { unitId } } });
    await expect(
      recordCollection(
        getScopedDb(managerB),
        collectionSchema.parse({
          paymentId: payment.id,
          amount: "1",
          collectionDate: "2025-01-01",
        }),
        "2025-12-15",
      ),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
