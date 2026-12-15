import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessDeniedError, InputError, type UserContext } from "@/lib/authz/types";
import { rootDb } from "@/lib/db/client";
import { getScopedDb } from "@/lib/db/scoped";
import { leaseLists } from "@/lib/leases/lists";
import {
  approveAsset,
  assetHistory,
  changesSinceApproval,
  returnAsset,
  sendForReview,
} from "@/lib/review/service";
import { statusAfterChange } from "@/lib/review/status";

/**
 * Phase 5 done when: no record enters totals before approval, and every
 * change is logged. Runs on a test building created here in organization A,
 * assigned to agent A and reviewer A.
 */

async function contextFor(prefix: string, org: "a" | "b" = "a"): Promise<UserContext> {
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

let agent: UserContext;
let reviewer: UserContext;
let manager: UserContext;
let assetId: string;
let unitId: string;

async function status() {
  return (await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } })).reviewStatus;
}

async function inArrears(): Promise<boolean> {
  const lists = await leaseLists(getScopedDb(manager), "2026-12-15");
  return lists.arrears.some((r) => r.assetId === assetId);
}

async function fields(work: Promise<unknown>) {
  try {
    await work;
  } catch (err) {
    if (err instanceof InputError) return err.fields;
    throw err;
  }
  throw new Error("expected an InputError");
}

/** An agent's edit, done the way the register actions do it. */
async function agentEdits(district: string) {
  const db = getScopedDb(agent);
  const a = await db.asset.findFirstOrThrow({ where: { id: assetId } });
  await db.asset.update({
    where: { id: assetId },
    data: { district, ...statusAfterChange(agent, a.reviewStatus) },
  });
}

async function seen(user: UserContext) {
  const a = await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } });
  return (await changesSinceApproval(getScopedDb(user), a)).lastChangeId;
}

beforeAll(async () => {
  agent = await contextFor("agent");
  reviewer = await contextFor("reviewer");
  manager = await contextFor("manager");
  const owner = await rootDb.owner.findFirstOrThrow({
    where: { organizationId: agent.organizationId },
  });
  // Created by the agent, as in the field.
  const db = getScopedDb(agent);
  const asset = await db.asset.create({
    data: {
      code: "REV-BLD-1",
      type: "BUILDING",
      ownerId: owner.id,
      agentId: agent.agentId,
      reviewStatus: "DRAFT",
    } as never,
  });
  assetId = asset.id;
  await rootDb.asset.update({ where: { id: assetId }, data: { reviewerId: reviewer.userId } });
  const unit = await db.unit.create({
    data: { assetId, code: "R1", type: "SHOP", occupancy: "OCCUPIED" } as never,
  });
  unitId = unit.id;
  // A lease from 2020 with one unpaid annual payment: 12,000 overdue.
  const lease = await rootDb.lease.create({
    data: {
      organizationId: agent.organizationId,
      unitId,
      tenantName: "مستأجر مراجعة",
      startDate: new Date("2020-01-01"),
      endDate: new Date("2020-12-31"),
      annualRent: "12000",
      paymentFrequency: "ANNUAL",
    },
  });
  await rootDb.payment.create({
    data: {
      organizationId: agent.organizationId,
      leaseId: lease.id,
      dueDate: new Date("2020-01-01"),
      amountDue: "12000",
    },
  });
});

afterAll(async () => {
  // Remove the test building so other files' counts for organization A hold.
  const leases = await rootDb.lease.findMany({ where: { unitId }, select: { id: true } });
  const leaseIds = leases.map((l) => l.id);
  await rootDb.payment.deleteMany({ where: { leaseId: { in: leaseIds } } });
  await rootDb.lease.deleteMany({ where: { id: { in: leaseIds } } });
  await rootDb.unit.deleteMany({ where: { assetId } });
  await rootDb.asset.delete({ where: { id: assetId } });
  await rootDb.$disconnect();
});

describe("review flow and totals", () => {
  it("a draft does not count, and stays out of the queue until sent", async () => {
    expect(await status()).toBe("DRAFT");
    expect(await inArrears()).toBe(false);
  });

  it("sent for review, it is pending and still does not count", async () => {
    await sendForReview(getScopedDb(agent), agent, assetId);
    expect(await status()).toBe("PENDING");
    expect(await inArrears()).toBe(false);
    expect(await fields(sendForReview(getScopedDb(agent), agent, assetId))).toEqual({
      _form: "alreadyPending",
    });
  });

  it("an agent edit while pending takes it back to draft", async () => {
    await agentEdits("الملقا");
    expect(await status()).toBe("DRAFT");
    await sendForReview(getScopedDb(agent), agent, assetId);
  });

  it("return needs the asset pending, and keeps the reason for the agent", async () => {
    await returnAsset(getScopedDb(reviewer), reviewer, assetId, "رقم الصك ناقص");
    const a = await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } });
    expect(a).toMatchObject({
      reviewStatus: "RETURNED",
      returnReason: "رقم الصك ناقص",
      returnedById: reviewer.userId,
    });
    expect(await inArrears()).toBe(false);
    expect(await fields(returnAsset(getScopedDb(reviewer), reviewer, assetId, "x"))).toEqual({
      _form: "notPending",
    });
  });

  it("a reviewer may correct only while it waits for review, and it stays pending", async () => {
    expect(statusAfterChange(reviewer, "PENDING")).toEqual({});
    await agentEdits("الياسمين");
    await sendForReview(getScopedDb(agent), agent, assetId);
    const db = getScopedDb(reviewer);
    await db.asset.update({
      where: { id: assetId },
      data: { deedNumber: "DEED-REV-1", ...statusAfterChange(reviewer, "PENDING") },
    });
    expect(await status()).toBe("PENDING");
  });

  it("approval is refused if the asset changed after the reviewer opened it", async () => {
    const before = await seen(reviewer);
    await getScopedDb(reviewer).asset.update({
      where: { id: assetId },
      data: { areaSqm: "500" },
    });
    expect(await fields(approveAsset(getScopedDb(reviewer), reviewer, assetId, before))).toEqual({
      _form: "assetChangedMeanwhile",
    });
  });

  it("approved, it counts in totals", async () => {
    await approveAsset(getScopedDb(reviewer), reviewer, assetId, await seen(reviewer));
    const a = await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } });
    expect(a).toMatchObject({
      reviewStatus: "APPROVED",
      approvedById: reviewer.userId,
      returnReason: null,
    });
    expect(await inArrears()).toBe(true);
  });

  it("the next change takes it out of totals again until approved", async () => {
    await agentEdits("النرجس");
    expect(await status()).toBe("DRAFT");
    expect(await inArrears()).toBe(false);
    const { changes, changedBy } = await changesSinceApproval(
      getScopedDb(manager),
      await rootDb.asset.findUniqueOrThrow({ where: { id: assetId } }),
    );
    // Only the district change since approval; the review steps are not "changes".
    expect(changes.flatMap((c) => c.fields.map((f) => [f.field, f.after]))).toEqual([
      ["district", "النرجس"],
    ]);
    expect([...changedBy]).toEqual([agent.userId]);
  });
});

describe("someone else approves the portfolio manager's changes", () => {
  it("the manager cannot approve after changing the asset; the reviewer can", async () => {
    const db = getScopedDb(manager);
    await db.asset.update({
      where: { id: assetId },
      data: { district: "العارض", ...statusAfterChange(manager, "DRAFT") },
    });
    await sendForReview(db, manager, assetId);
    expect(await fields(approveAsset(db, manager, assetId, await seen(manager)))).toEqual({
      _form: "needsOtherApprover",
    });
    await approveAsset(getScopedDb(reviewer), reviewer, assetId, await seen(reviewer));
    expect(await status()).toBe("APPROVED");
  });

  it("the manager can approve when only others changed it", async () => {
    await agentEdits("حطين");
    await sendForReview(getScopedDb(agent), agent, assetId);
    await approveAsset(getScopedDb(manager), manager, assetId, await seen(manager));
    expect(await status()).toBe("APPROVED");
  });
});

describe("scope", () => {
  it("another organization cannot send, approve or return the asset", async () => {
    const other = await contextFor("manager", "b");
    const db = getScopedDb(other);
    await expect(sendForReview(db, other, assetId)).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(approveAsset(db, other, assetId, "none")).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    await expect(returnAsset(db, other, assetId, "x")).rejects.toBeInstanceOf(AccessDeniedError);
  });
});

describe("every change is logged", () => {
  it("each review step is in the audit log with who did it", async () => {
    const entries = await rootDb.auditLog.findMany({
      where: { entity: "Asset", entityId: assetId, action: "UPDATE" },
      orderBy: { createdAt: "asc" },
    });
    const steps = entries
      .map((e) => [
        (e.before as { reviewStatus: string }).reviewStatus,
        (e.after as { reviewStatus: string }).reviewStatus,
        e.userId,
      ])
      .filter(([b, a]) => b !== a);
    expect(steps).toContainEqual(["DRAFT", "PENDING", agent.userId]);
    expect(steps).toContainEqual(["PENDING", "RETURNED", reviewer.userId]);
    expect(steps).toContainEqual(["PENDING", "APPROVED", reviewer.userId]);
    expect(steps).toContainEqual(["PENDING", "APPROVED", manager.userId]);
    expect(steps).toContainEqual(["PENDING", "DRAFT", agent.userId]);
  });

  it("the asset history shows data changes and review steps, newest first, without personal data", async () => {
    const { entries, truncated } = await assetHistory(getScopedDb(agent), assetId);
    expect(truncated).toBe(false);
    const times = entries.map((e) => e.at.getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(entries.some((e) => e.entity === "Unit" && e.action === "CREATE")).toBe(true);
    const reasons = entries.flatMap((e) =>
      e.fields.filter((f) => f.field === "returnReason").map((f) => f.after),
    );
    expect(reasons).toContain("رقم الصك ناقص");
    expect(JSON.stringify(entries)).not.toContain("مستأجر مراجعة");
  });

  it("another organization reads no history for the asset", async () => {
    const other = await contextFor("manager", "b");
    const { entries } = await assetHistory(getScopedDb(other), assetId);
    expect(entries).toEqual([]);
  });
});
