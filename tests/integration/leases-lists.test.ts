import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import type { UserContext } from "@/lib/authz/types";
import { rootDb } from "@/lib/db/client";
import { getScopedDb } from "@/lib/db/scoped";
import { leaseLists } from "@/lib/leases/lists";

/**
 * Phase 4 lists against the seed: building A-BLD-001 (approved), unit 101
 * leased for 2026 at 60,000 quarterly with the first two quarters collected.
 * A second lease is added to unit 102 for these tests and removed after.
 * Every expected figure is worked out by hand for 15 December 2026.
 */

const TODAY = "2026-12-15";

/** Only this building: other test files may leave leases elsewhere in organization A. */
const building = <T extends { assetCode: string }>(rows: T[]) =>
  rows.filter((r) => r.assetCode === "A-BLD-001");

async function contextFor(prefix: string, org: "a" | "b"): Promise<UserContext> {
  const u = await rootDb.user.findUniqueOrThrow({
    where: { email: `${prefix}.${org}@example.test` },
  });
  return {
    userId: u.id,
    organizationId: u.organizationId,
    role: u.role as Role,
    ownerId: u.ownerId,
    agentId: u.agentId,
  };
}

let extraLeaseId: string;
let buildingId: string;

beforeAll(async () => {
  const building = await rootDb.asset.findFirstOrThrow({ where: { code: "A-BLD-001" } });
  buildingId = building.id;
  const unit = await rootDb.unit.findFirstOrThrow({ where: { assetId: building.id, code: "102" } });
  // 24,000 a year monthly from 1 June 2026: 2,000 due on the 1st of each month,
  // nothing collected. Due by 15 December: June to December, 7 x 2,000 = 14,000.
  const lease = await rootDb.lease.create({
    data: {
      organizationId: building.organizationId,
      unitId: unit.id,
      tenantName: "مستأجر قائمة",
      startDate: new Date("2026-06-01"),
      endDate: new Date("2027-05-31"),
      annualRent: "24000.00",
      paymentFrequency: "MONTHLY",
    },
  });
  extraLeaseId = lease.id;
  await rootDb.payment.createMany({
    data: Array.from({ length: 12 }, (_, i) => ({
      organizationId: building.organizationId,
      leaseId: lease.id,
      dueDate: new Date(Date.UTC(2026, 5 + i, 1)),
      amountDue: "2000.00",
    })),
  });
});

afterAll(async () => {
  await rootDb.payment.deleteMany({ where: { leaseId: extraLeaseId } });
  await rootDb.lease.delete({ where: { id: extraLeaseId } });
  await rootDb.$disconnect();
});

describe("lease lists on 15 December 2026", () => {
  it("arrears report: aged per lease, largest first, bands add up to the total", async () => {
    const { arrears, arrearsTotal } = await leaseLists(
      getScopedDb(await contextFor("manager", "a")),
      TODAY,
    );
    // Unit 101: 1 Jul 15,000 (167 days, 91-365) + 1 Oct 15,000 (75 days, up to 90).
    // Unit 102: Jul 1 to Sep 1 are 167, 137 and 105 days late (91-365) = 6,000;
    // Oct 1, Nov 1, Dec 1 are 75, 44 and 14 days late (up to 90) = 6,000;
    // Jun 1 is 197 days late (91-365) = 2,000. So 8,000 + 6,000 = 14,000.
    expect(building(arrears).map((r) => [r.unitCode, r.ageing])).toEqual([
      ["101", { upTo90: 1_500_000, upTo365: 1_500_000, over365: 0, total: 3_000_000 }],
      ["102", { upTo90: 600_000, upTo365: 800_000, over365: 0, total: 1_400_000 }],
    ]);
    expect(arrearsTotal).toEqual({
      upTo90: 2_100_000,
      upTo365: 2_300_000,
      over365: 0,
      total: 4_400_000,
    });
  });

  it("expiry alerts: unit 101 ends on 31 December, 16 days away", async () => {
    const { alerts } = await leaseLists(getScopedDb(await contextFor("manager", "a")), TODAY);
    expect(building(alerts).map((a) => [a.unitCode, a.state, a.daysLeft])).toEqual([
      ["101", "endingSoon", 16],
    ]);
  });

  it("uncollected units: only the running lease with nothing collected", async () => {
    const { uncollected } = await leaseLists(getScopedDb(await contextFor("manager", "a")), TODAY);
    expect(building(uncollected).map((r) => [r.unitCode, r.ageing.total])).toEqual([
      ["102", 1_400_000],
    ]);
  });

  it("a renewal removes the alert", async () => {
    const { alerts } = await leaseLists(
      getScopedDb(await contextFor("manager", "a")),
      "2027-03-15",
    );
    // Unit 102's lease ends 31 May 2027 (77 days); unit 101's has ended.
    expect(building(alerts).map((a) => [a.unitCode, a.state])).toEqual([
      ["101", "ended"],
      ["102", "endingSoon"],
    ]);
  });

  it("a draft asset leaves arrears and uncollected, but keeps its alerts", async () => {
    await rootDb.asset.update({ where: { id: buildingId }, data: { reviewStatus: "DRAFT" } });
    try {
      const lists = await leaseLists(getScopedDb(await contextFor("manager", "a")), TODAY);
      expect(lists.arrears).toHaveLength(0);
      expect(lists.arrearsTotal.total).toBe(0);
      expect(lists.uncollected).toHaveLength(0);
      expect(building(lists.alerts).map((a) => [a.unitCode, a.reviewStatus])).toEqual([
        ["101", "DRAFT"],
      ]);
    } finally {
      await rootDb.asset.update({ where: { id: buildingId }, data: { reviewStatus: "APPROVED" } });
    }
  });

  it("each user sees only their scope", async () => {
    const agent = await leaseLists(getScopedDb(await contextFor("agent", "a")), TODAY);
    expect(building(agent.arrears).map((r) => r.unitCode)).toEqual(["101", "102"]);
    const otherOrg = await leaseLists(getScopedDb(await contextFor("manager", "b")), TODAY);
    expect(otherOrg.arrears.some((r) => r.assetCode.startsWith("A-"))).toBe(false);
    expect(otherOrg.alerts.some((r) => r.assetCode.startsWith("A-"))).toBe(false);
  });
});
