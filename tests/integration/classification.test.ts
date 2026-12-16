import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UserContext } from "@/lib/authz/types";
import { ruleFormSchema } from "@/lib/classification/rules";
import {
  classificationReport,
  loadStartingRules,
  ruleList,
  saveRule,
} from "@/lib/classification/service";
import { rootDb } from "@/lib/db/client";
import { getScopedDb } from "@/lib/db/scoped";
import { todayInRiyadh } from "@/lib/leases/dates";

/**
 * Phase 7 step 4, against the seeded test database: with the starting rules
 * every approved asset has a status (the Phase 7 "done when"); rules belong to
 * one organization; editing another organization's rule does nothing.
 * Rules added here use order 9000 and are removed afterwards.
 */

let adminA: UserContext;
let adminB: UserContext;
let managerA: UserContext;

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

const clean = () => rootDb.classificationRule.deleteMany({ where: { priority: { gte: 9000 } } });
const today = todayInRiyadh();

beforeAll(async () => {
  adminA = await contextFor("admin", "a");
  adminB = await contextFor("admin", "b");
  managerA = await contextFor("manager", "a");
  await clean();
});
afterAll(clean);

const form = (over: Record<string, string>) =>
  ruleFormSchema.parse({
    priority: "9000",
    name: "Test rule",
    check: "ANY",
    status: "DISPUTED",
    proposedAction: "Test action",
    active: "on",
    effectiveFrom: "2026-01-01",
    ...over,
  });

describe("classification with the starting rules", () => {
  it("every approved asset has a status, and only approved assets are listed", async () => {
    const report = await classificationReport(getScopedDb(managerA), today);
    const approved = await rootDb.asset.count({
      where: { organizationId: managerA.organizationId, reviewStatus: "APPROVED" },
    });
    expect(report.assets).toHaveLength(approved);
    expect(report.assets.length).toBeGreaterThan(0);
    expect(report.assets.filter((a) => a.status === null)).toEqual([]);
    expect(report.unclassified).toBe(0);
  });

  it("the seeded land plot is undeveloped land with its fee as value at risk", async () => {
    const report = await classificationReport(getScopedDb(managerA), today);
    const land = report.assets.find((a) => a.code === "A-LND-001");
    expect(land?.status).toBe("UNDEVELOPED_LAND");
    // 6,200 m2 x SAR 1,500 x 7.5% = SAR 697,500
    expect(land?.feesHalalas).toBe(69_750_000);
    expect(land?.valueAtRiskHalalas).toBe(69_750_000);
  });

  it("is ranked by value at risk, highest first", async () => {
    const { assets } = await classificationReport(getScopedDb(managerA), today);
    const values = assets.map((a) => a.valueAtRiskHalalas);
    expect(values).toEqual([...values].sort((x, y) => y - x));
  });
});

describe("editing rules", () => {
  it("a rule saved by A's administrator is A's only, and is in the audit log", async () => {
    const db = getScopedDb(adminA);
    const id = await saveRule(db, adminA.organizationId, form({ priority: "9001" }));
    expect(id).not.toBeNull();
    expect((await ruleList(getScopedDb(adminB))).some((r) => r.id === id)).toBe(false);

    const audit = await rootDb.auditLog.count({
      where: { entity: "ClassificationRule", entityId: id!, action: "CREATE" },
    });
    expect(audit).toBe(1);
  });

  it("B's administrator cannot edit A's rule", async () => {
    const ruleA = (await ruleList(getScopedDb(adminA)))[0];
    const result = await saveRule(
      getScopedDb(adminB),
      adminB.organizationId,
      form({ ruleId: ruleA.id, name: "Changed by B" }),
    );
    expect(result).toBeNull();
    const after = await rootDb.classificationRule.findUniqueOrThrow({ where: { id: ruleA.id } });
    expect(after.name).toBe(ruleA.name);
  });

  it("the starting rules load only into an organization with no rules", async () => {
    expect(await loadStartingRules(getScopedDb(adminA), adminA.organizationId, "ar", today)).toBe(
      0,
    );
  });
});
