import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { UserContext } from "@/lib/authz/types";
import { rootDb } from "@/lib/db/client";
import { getScopedDb } from "@/lib/db/scoped";
import { vacantFeeReport, whiteLandReport } from "@/lib/fees/queries";

/**
 * Rest houses pay neither the white land fee nor the vacant property fee
 * (decided 17 December 2026). A vacant, approved rest house with a market
 * value and a large area is added, with a vacant fee rate in force, and must
 * not appear in either estimate. Everything added here is removed afterwards.
 */

const ID = "it-rest-house-fees";
const RATE = "it-rest-house-vacant-rate";
const DAY = "2026-12-17";
let manager: UserContext;

async function clean() {
  await rootDb.unit.deleteMany({ where: { assetId: ID } });
  await rootDb.restHouseDetails.deleteMany({ where: { assetId: ID } });
  await rootDb.asset.deleteMany({ where: { id: ID } });
  await rootDb.feeParameter.deleteMany({ where: { id: RATE } });
}

beforeAll(async () => {
  await clean();
  const u = await rootDb.user.findUniqueOrThrow({ where: { email: "manager.a@example.test" } });
  manager = {
    userId: u.id,
    organizationId: u.organizationId,
    role: u.role,
    ownerId: u.ownerId,
    agentId: u.agentId,
  };
  const owner = await rootDb.owner.findFirstOrThrow({
    where: { organizationId: u.organizationId },
  });
  await rootDb.asset.create({
    data: {
      id: ID,
      organizationId: u.organizationId,
      ownerId: owner.id,
      code: "IT-RST-FEE",
      type: "REST_HOUSE",
      reviewStatus: "APPROVED",
      areaSqm: "20000",
    },
  });
  await rootDb.restHouseDetails.create({
    data: { assetId: ID, organizationId: u.organizationId, marketValue: "5000000" },
  });
  await rootDb.unit.create({
    data: {
      organizationId: u.organizationId,
      assetId: ID,
      code: "1",
      type: "WHOLE_PROPERTY",
      occupancy: "VACANT",
      vacancyStartDate: new Date("2020-01-01"),
    },
  });
  await rootDb.feeParameter.create({
    data: {
      id: RATE,
      organizationId: u.organizationId,
      key: "VACANT_FEE_RATE",
      value: "2.5",
      isEstimate: true,
      effectiveFrom: new Date("2026-01-02"),
    },
  });
});
afterAll(clean);

describe("rest house fees", () => {
  it("are not in the vacant property fee estimate", async () => {
    const report = await vacantFeeReport(getScopedDb(manager), DAY);
    expect(report.buildings.map((b) => b.assetId)).not.toContain(ID);
    expect(JSON.stringify(report)).not.toContain("IT-RST-FEE");
  });

  it("are not in the white land fee estimate", async () => {
    const report = await whiteLandReport(getScopedDb(manager), DAY);
    expect(JSON.stringify(report)).not.toContain(ID);
    expect(JSON.stringify(report)).not.toContain("IT-RST-FEE");
  });

  it("asking for the rest house by id gives no vacant fee line", async () => {
    const report = await vacantFeeReport(getScopedDb(manager), DAY, ID);
    expect(report.buildings).toEqual([]);
    expect(report.totalFeeHalalas).toBe(0);
  });
});
