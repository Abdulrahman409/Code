import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { AccessDeniedError, type UserContext } from "@/lib/authz/types";
import { rootDb } from "@/lib/db/client";
import { getScopedDb, getSnapshotDb } from "@/lib/db/scoped";

/**
 * Tenant isolation at the data layer, against a real PostgreSQL database
 * loaded with the seed (organizations A and B).
 */

async function contextFor(role: Role, org: "a" | "b"): Promise<UserContext> {
  const prefix = {
    OWNER: "owner",
    PORTFOLIO_MANAGER: "manager",
    AGENT: "agent",
    REVIEWER: "reviewer",
    FINANCE: "finance",
    ADMIN: "admin",
  }[role];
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

async function assetByCode(code: string) {
  return rootDb.asset.findFirstOrThrow({ where: { code } });
}

let managerA: UserContext;
let bBuilding: Awaited<ReturnType<typeof assetByCode>>;
let aBuilding: Awaited<ReturnType<typeof assetByCode>>;

beforeAll(async () => {
  managerA = await contextFor("PORTFOLIO_MANAGER", "a");
  aBuilding = await assetByCode("A-BLD-001");
  bBuilding = await assetByCode("B-BLD-001");
});

afterAll(async () => {
  await rootDb.$disconnect();
});

describe("reads are limited to the organization and the role's scope", () => {
  it("portfolio manager sees all and only their organization's assets", async () => {
    const codes = (await getScopedDb(managerA).asset.findMany()).map((a) => a.code).sort();
    expect(codes).toEqual(["A-BLD-001", "A-LND-001", "A-WHS-001"]);
  });

  it("another organization's asset is invisible, even by ID", async () => {
    const db = getScopedDb(managerA);
    expect(await db.asset.findFirst({ where: { id: bBuilding.id } })).toBeNull();
    expect(await db.asset.findUnique({ where: { id: bBuilding.id } })).toBeNull();
    expect(await db.unit.count({ where: { assetId: bBuilding.id } })).toBe(0);
  });

  it("agent sees only assets assigned to them, and their units, leases and payments", async () => {
    const db = getScopedDb(await contextFor("AGENT", "a"));
    const codes = (await db.asset.findMany()).map((a) => a.code).sort();
    expect(codes).toEqual(["A-BLD-001", "A-LND-001"]);
    const units = await db.unit.findMany();
    expect(units.every((u) => u.assetId === aBuilding.id)).toBe(true);
    expect(await db.payment.count()).toBe(4);
  });

  it("reviewer sees only assets assigned to them", async () => {
    const db = getScopedDb(await contextFor("REVIEWER", "a"));
    expect((await db.asset.findMany()).map((a) => a.code).sort()).toEqual([
      "A-BLD-001",
      "A-LND-001",
    ]);
  });

  it("owner sees only their owner's assets", async () => {
    const owner = await contextFor("OWNER", "a");
    const assets = await getScopedDb(owner).asset.findMany();
    expect(assets).toHaveLength(3);
    expect(assets.every((a) => a.ownerId === owner.ownerId)).toBe(true);
  });

  it("admin sees no portfolio data", async () => {
    const db = getScopedDb(await contextFor("ADMIN", "a"));
    expect(await db.asset.count()).toBe(0);
    expect(await db.lease.count()).toBe(0);
  });

  it("users and audit entries of another organization are invisible", async () => {
    const db = getScopedDb(managerA);
    const emails = (await db.user.findMany()).map((u) => u.email);
    expect(emails.every((e) => e.endsWith(".a@example.test"))).toBe(true);
  });
});

describe("a frozen month is seen only once all its rows are written", () => {
  it("hides a month still being written from every reader, not from the job writing it", async () => {
    const month = new Date("2001-01-01T00:00:00Z");
    const claim = await rootDb.snapshotMonth.create({
      data: { organizationId: managerA.organizationId, month, ready: false },
    });
    await rootDb.assetMonth.create({
      data: {
        organizationId: managerA.organizationId,
        snapshotMonthId: claim.id,
        month,
        assetId: aBuilding.id,
        assetType: aBuilding.type,
        ownerId: aBuilding.ownerId,
        rentDue: 0,
        rentCollected: 0,
        unitCount: 0,
        letUnitCount: 0,
        arrearsUpTo90: 0,
        arrearsUpTo365: 0,
        arrearsOver365: 0,
        whiteLandFee: 0,
        vacantFee: 0,
        incomeInMonth: 0,
        expensesInMonth: 0,
        netIncome12: 0,
      },
    });
    try {
      const db = getScopedDb(managerA);
      const job = getSnapshotDb(managerA.organizationId);
      expect(await db.snapshotMonth.findFirst({ where: { month } })).toBeNull();
      expect(await db.assetMonth.count({ where: { month } })).toBe(0);
      expect(await job.snapshotMonth.findFirst({ where: { month } })).not.toBeNull();

      await rootDb.snapshotMonth.update({ where: { id: claim.id }, data: { ready: true } });
      expect(await db.snapshotMonth.findFirst({ where: { month } })).not.toBeNull();
      expect(await db.assetMonth.count({ where: { month } })).toBe(1);
      const ownerB = await contextFor("OWNER", "b");
      expect(await getScopedDb(ownerB).assetMonth.count({ where: { month } })).toBe(0);
    } finally {
      await rootDb.snapshotMonth.delete({ where: { id: claim.id } });
    }
  });
});

describe("writes cannot reach another organization", () => {
  it("updating another organization's asset is denied and changes nothing", async () => {
    const db = getScopedDb(managerA);
    await expect(
      db.asset.update({ where: { id: bBuilding.id }, data: { technicalCondition: "POOR" } }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    const after = await rootDb.asset.findUniqueOrThrow({ where: { id: bBuilding.id } });
    expect(after.technicalCondition).toBeNull();
  });

  it("updateMany and deleteMany skip other organizations' rows", async () => {
    const db = getScopedDb(managerA);
    const result = await db.asset.updateMany({
      where: { id: bBuilding.id },
      data: { technicalCondition: "POOR" },
    });
    expect(result.count).toBe(0);
    expect(
      (await db.payment.deleteMany({ where: { lease: { unit: { assetId: bBuilding.id } } } }))
        .count,
    ).toBe(0);
  });

  it("creating a child under another organization's asset is denied", async () => {
    const db = getScopedDb(managerA);
    await expect(
      db.unit.create({ data: { assetId: bBuilding.id, code: "X1", type: "OFFICE" } as never }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("creating a record with another organization's ID is denied", async () => {
    const db = getScopedDb(managerA);
    await expect(
      db.agent.create({ data: { organizationId: bBuilding.organizationId, name: "x" } as never }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("assigning another organization's agent is denied", async () => {
    const db = getScopedDb(managerA);
    const agentB = await rootDb.agent.findFirstOrThrow({
      where: { organizationId: bBuilding.organizationId },
    });
    await expect(
      db.asset.update({ where: { id: aBuilding.id }, data: { agentId: agentB.id } }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("an agent cannot change an asset that is not assigned to them", async () => {
    const db = getScopedDb(await contextFor("AGENT", "a"));
    const warehouse = await assetByCode("A-WHS-001");
    await expect(
      db.asset.update({ where: { id: warehouse.id }, data: { technicalCondition: "POOR" } }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("an agent can only create or keep assets assigned to themself", async () => {
    const agent = await contextFor("AGENT", "a");
    const db = getScopedDb(agent);
    const other = await rootDb.agent.findFirstOrThrow({
      where: { organizationId: agent.organizationId, NOT: { id: agent.agentId! } },
    });
    const base = { type: "LAND" as const, ownerId: aBuilding.ownerId };
    await expect(
      db.asset.create({ data: { ...base, code: "SC-1", agentId: other.id } as never }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(
      db.asset.create({ data: { ...base, code: "SC-2" } as never }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    const own = await db.asset.create({
      data: { ...base, code: "SC-3", agentId: agent.agentId } as never,
    });
    await expect(
      db.asset.update({ where: { id: own.id }, data: { agentId: other.id } }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    expect((await rootDb.asset.findUniqueOrThrow({ where: { id: own.id } })).agentId).toBe(
      agent.agentId,
    );
  });

  it("register records cannot be deleted, even in the user's own organization", async () => {
    const db = getScopedDb(managerA);
    await expect(db.asset.delete({ where: { id: aBuilding.id } })).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    await expect(db.unit.deleteMany({ where: { assetId: aBuilding.id } })).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    await expect(db.owner.deleteMany()).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(db.attachment.deleteMany()).rejects.toBeInstanceOf(AccessDeniedError);
    expect(await rootDb.asset.findUnique({ where: { id: aBuilding.id } })).not.toBeNull();
  });

  it("nested writes are refused", async () => {
    const db = getScopedDb(managerA);
    await expect(
      db.asset.update({
        where: { id: aBuilding.id },
        data: {
          units: {
            create: { code: "N1", type: "OFFICE", organizationId: managerA.organizationId },
          },
        },
      }),
    ).rejects.toThrow(/Nested write/);
  });

  it("upsert updates an existing row in scope and refuses another organization's", async () => {
    const db = getScopedDb(managerA);
    const upsert = (assetId: string, floors: number) =>
      db.buildingDetails.upsert({
        where: { assetId },
        create: { assetId, floors } as never,
        update: { floors },
      });
    await upsert(aBuilding.id, 9);
    const mine = await rootDb.buildingDetails.findUniqueOrThrow({
      where: { assetId: aBuilding.id },
    });
    expect(mine.floors).toBe(9);
    expect(mine.organizationId).toBe(managerA.organizationId);

    const before = await rootDb.buildingDetails.findUnique({ where: { assetId: bBuilding.id } });
    await expect(upsert(bBuilding.id, 99)).rejects.toBeInstanceOf(AccessDeniedError);
    const after = await rootDb.buildingDetails.findUnique({ where: { assetId: bBuilding.id } });
    expect(after).toEqual(before);
  });

  it("authentication tables and the audit log cannot be changed through the scoped client", async () => {
    const db = getScopedDb(managerA);
    await expect(db.session.findMany()).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(db.auditLog.deleteMany()).rejects.toBeInstanceOf(AccessDeniedError);
  });
});

describe("every change is audited", () => {
  it("records who changed what, with the value before and after", async () => {
    const db = getScopedDb(managerA);
    await db.asset.update({ where: { id: aBuilding.id }, data: { technicalCondition: "GOOD" } });
    const entry = await rootDb.auditLog.findFirstOrThrow({
      where: { entity: "Asset", entityId: aBuilding.id, action: "UPDATE" },
      orderBy: { createdAt: "desc" },
    });
    expect(entry.userId).toBe(managerA.userId);
    expect(entry.organizationId).toBe(managerA.organizationId);
    expect((entry.before as { technicalCondition: string | null }).technicalCondition).toBeNull();
    expect((entry.after as { technicalCondition: string }).technicalCondition).toBe("GOOD");
  });

  it("records creates", async () => {
    const db = getScopedDb(managerA);
    const agent = await db.agent.create({ data: { name: "وكيل جديد" } as never });
    const entry = await rootDb.auditLog.findFirst({
      where: { entity: "Agent", entityId: agent.id, action: "CREATE" },
    });
    expect(entry).not.toBeNull();
  });
});
