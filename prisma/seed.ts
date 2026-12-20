/**
 * Demo and test data. Never real people or real deeds.
 *
 *   npm run db:seed            reset all data and load the demo data
 *   npm run db:seed -- --if-empty   load only when the database has no organization
 *
 * Two organizations (A and B), each with one owner, one user per role,
 * two agents and three assets (land, warehouse, building with units).
 * The password for every seeded user is SEED_PASSWORD (see .env.example).
 */
import "dotenv/config";
import { hashPassword } from "better-auth/crypto";
import { rootDb as db } from "../src/lib/db/client";
import type { Role } from "../src/generated/prisma/enums";
import { STARTING_RULES } from "../src/lib/classification/rules";
import { startingThresholds } from "../src/lib/compare/thresholds";
import { startingScenarioSettings } from "../src/lib/scenarios/settings";

const PASSWORD = process.env.SEED_PASSWORD ?? "Demo-Pass-2027";
const ROLES: Role[] = ["OWNER", "PORTFOLIO_MANAGER", "AGENT", "REVIEWER", "FINANCE", "ADMIN"];

export const ROLE_EMAIL_PREFIX: Record<Role, string> = {
  OWNER: "owner",
  PORTFOLIO_MANAGER: "manager",
  AGENT: "agent",
  REVIEWER: "reviewer",
  FINANCE: "finance",
  ADMIN: "admin",
};

const ROLE_NAMES: Record<Role, string> = {
  OWNER: "المالك التجريبي",
  PORTFOLIO_MANAGER: "مدير المحفظة التجريبي",
  AGENT: "الوكيل التجريبي",
  REVIEWER: "المراجع التجريبي",
  FINANCE: "المالية التجريبي",
  ADMIN: "مدير النظام التجريبي",
};

async function wipe() {
  // Children first.
  await db.auditLog.deleteMany();
  await db.assetMonth.deleteMany();
  await db.snapshotMonth.deleteMany();
  await db.aiReadingCall.deleteMany();
  await db.attachment.deleteMany();
  await db.caseContact.deleteMany();
  await db.arrearsCase.deleteMany();
  await db.maintenanceRequest.deleteMany();
  await db.complianceDocument.deleteMany();
  await db.documentType.deleteMany();
  await db.contractorRate.deleteMany();
  await db.contractor.deleteMany();
  await db.tenantTile.deleteMany();
  await db.ticketCounter.deleteMany();
  await db.jobType.deleteMany();
  await db.scenarioChoice.deleteMany();
  await db.scenario.deleteMany();
  await db.calendarBlock.deleteMany();
  await db.calendarLink.deleteMany();
  await db.booking.deleteMany();
  await db.statementBatch.deleteMany();
  await db.statementMapping.deleteMany();
  await db.shortTermPeriod.deleteMany();
  await db.expense.deleteMany();
  await db.submission.deleteMany();
  await db.payment.deleteMany();
  await db.lease.deleteMany();
  await db.unit.deleteMany();
  await db.landDetails.deleteMany();
  await db.warehouseDetails.deleteMany();
  await db.buildingDetails.deleteMany();
  await db.restHouseDetails.deleteMany();
  await db.asset.deleteMany();
  await db.importDuplicate.deleteMany();
  await db.importBatch.deleteMany();
  await db.importMapping.deleteMany();
  await db.classificationRule.deleteMany();
  await db.feeParameter.deleteMany();
  await db.declineThreshold.deleteMany();
  await db.scenarioSetting.deleteMany();
  await db.setting.deleteMany();
  await db.session.deleteMany();
  await db.account.deleteMany();
  await db.verification.deleteMany();
  await db.rateLimit.deleteMany();
  await db.user.deleteMany();
  await db.agent.deleteMany();
  await db.owner.deleteMany();
  await db.organization.deleteMany();
}

async function seedOrganization(letter: "a" | "b", passwordHash: string) {
  const L = letter.toUpperCase();
  const org = await db.organization.create({
    data: { name: `المؤسسة التجريبية ${L}` },
  });
  const owner = await db.owner.create({
    data: { organizationId: org.id, name: `المالك ${L} للاستثمار العقاري`, type: "COMPANY" },
  });
  const [agent1, agent2] = await Promise.all(
    [1, 2].map((n) =>
      db.agent.create({
        data: { organizationId: org.id, name: `وكيل ${L}${n}`, relationshipType: "EMPLOYEE" },
      }),
    ),
  );

  const users: Record<string, string> = {};
  for (const role of ROLES) {
    const email = `${ROLE_EMAIL_PREFIX[role]}.${letter}@example.test`;
    const user = await db.user.create({
      data: {
        name: `${ROLE_NAMES[role]} ${L}`,
        email,
        emailVerified: true,
        organizationId: org.id,
        role,
        ownerId: role === "OWNER" ? owner.id : null,
        agentId: role === "AGENT" ? agent1.id : null,
      },
    });
    await db.account.create({
      data: {
        userId: user.id,
        accountId: user.id,
        providerId: "credential",
        password: passwordHash,
      },
    });
    users[role] = user.id;
  }

  const base = { organizationId: org.id, ownerId: owner.id };

  // Land: assigned to agent 1 and the reviewer, approved.
  const land = await db.asset.create({
    data: {
      ...base,
      code: `${L}-LND-001`,
      type: "LAND",
      deedNumber: `DEMO-${L}-1001`,
      district: "النرجس",
      latitude: "24.856700",
      longitude: "46.660100",
      areaSqm: "6200.00",
      agentId: agent1.id,
      reviewerId: users.REVIEWER,
      reviewStatus: "APPROVED",
      approvedAt: new Date(),
      approvedById: users.REVIEWER,
    },
  });
  await db.landDetails.create({
    data: {
      assetId: land.id,
      organizationId: org.id,
      use: "residential",
      insideUrbanBoundary: true,
      priorityCategory: 2,
      estimatedValue: "9300000.00",
      pricePerSqm: "1500.00",
      fencing: "partial",
    },
  });

  // Warehouse: assigned to agent 2, pending review.
  const warehouse = await db.asset.create({
    data: {
      ...base,
      code: `${L}-WHS-001`,
      name: `مستودعات السلي ${L}`,
      type: "WAREHOUSE",
      deedNumber: `DEMO-${L}-2001`,
      district: "السلي",
      areaSqm: "3000.00",
      agentId: agent2.id,
      reviewStatus: "PENDING",
    },
  });
  await db.warehouseDetails.create({
    data: {
      assetId: warehouse.id,
      organizationId: org.id,
      numberOfUnits: 2,
      leasableAreaSqm: "2800.00",
      marketValue: "6000000.00",
    },
  });
  await db.unit.createMany({
    data: [1, 2].map((n) => ({
      organizationId: org.id,
      assetId: warehouse.id,
      code: `W${n}`,
      type: "SUB_WAREHOUSE" as const,
      areaSqm: "1400.00",
    })),
  });

  // Building: assigned to agent 1 and the reviewer, approved, with units and one lease.
  const building = await db.asset.create({
    data: {
      ...base,
      code: `${L}-BLD-001`,
      name: `عمارة العليا ${L}`,
      type: "BUILDING",
      deedNumber: `DEMO-${L}-3001`,
      district: "العليا",
      // Demo location in Al Olaya, so the overview map has more than one pin.
      latitude: "24.695000",
      longitude: "46.685000",
      areaSqm: "1200.00",
      agentId: agent1.id,
      reviewerId: users.REVIEWER,
      reviewStatus: "APPROVED",
      approvedAt: new Date(),
      approvedById: users.REVIEWER,
    },
  });
  await db.buildingDetails.create({
    data: {
      assetId: building.id,
      organizationId: org.id,
      floors: 4,
      unitsCount: 3,
      yearBuilt: 2012,
      hvacSystem: "split units",
      lifts: "1 passenger lift",
      fireSystems: "alarm and extinguishers",
      marketValue: "14500000.00",
    },
  });
  const units = await Promise.all(
    ["101", "102", "S1"].map((code) =>
      db.unit.create({
        data: {
          organizationId: org.id,
          assetId: building.id,
          code,
          type: code === "S1" ? "SHOP" : "APARTMENT",
          areaSqm: code === "S1" ? "90.00" : "140.00",
          occupancy: code === "102" ? "VACANT" : "OCCUPIED",
          vacancyStartDate: code === "102" ? new Date("2026-03-01") : null,
        },
      }),
    ),
  );
  const lease = await db.lease.create({
    data: {
      organizationId: org.id,
      unitId: units[0].id,
      tenantName: "مستأجر تجريبي",
      startDate: new Date("2026-01-01"),
      endDate: new Date("2026-12-31"),
      annualRent: "60000.00",
      paymentFrequency: "QUARTERLY",
      ejarContractNumber: `DEMO-EJ-${L}-1`,
    },
  });
  await db.payment.createMany({
    data: ["2026-01-01", "2026-04-01", "2026-07-01", "2026-10-01"].map((d, i) => ({
      organizationId: org.id,
      leaseId: lease.id,
      dueDate: new Date(d),
      amountDue: "15000.00",
      amountCollected: i < 2 ? "15000.00" : "0.00",
      collectionDate: i < 2 ? new Date(d) : null,
    })),
  });

  // AI reading threshold (decided 15 December 2026: 80%).
  await db.setting.create({
    data: { organizationId: org.id, key: "AI_LOW_CONFIDENCE_THRESHOLD", value: "0.80" },
  });
  // Arrears cases open by themselves after 30 days late (demo value, set in settings).
  await db.setting.create({
    data: { organizationId: org.id, key: "ARREARS_CASE_DAYS", value: "30" },
  });
  // Maintenance: work orders above 5,000 SAR wait for the manager (demo value),
  // and example job types the company can rename or switch off.
  await db.setting.create({
    data: { organizationId: org.id, key: "MAINTENANCE_APPROVAL_LIMIT", value: "5000" },
  });
  await db.jobType.createMany({
    data: ["سباكة", "كهرباء", "تكييف", "نجارة", "دهان", "أخرى"].map((name, i) => ({
      organizationId: org.id,
      name,
      sortOrder: i + 1,
    })),
  });
  // The tenant page's six tiles, each pointing to one of the job types above
  // (an example mapping the manager can change).
  const jobs = new Map(
    (await db.jobType.findMany({ where: { organizationId: org.id } })).map((j) => [j.name, j.id]),
  );
  await db.tenantTile.createMany({
    data: (
      [
        ["ELECTRICAL", "كهرباء"],
        ["PLUMBING", "سباكة"],
        ["AC", "تكييف"],
        ["STRUCTURAL", "نجارة"],
        ["CLEANING", "أخرى"],
        ["OTHER", "أخرى"],
      ] as const
    ).map(([category, name]) => ({
      organizationId: org.id,
      category,
      jobTypeId: jobs.get(name)!,
    })),
  });

  // Compliance: example document types. The lead days, authorities and the
  // property or unit types that must hold each one are examples for the
  // company to set; they are not rules.
  await db.documentType.createMany({
    data: [
      {
        name: "رخصة بلدي",
        level: "UNIT" as const,
        leadDays: 60,
        defaultAuthority: "وزارة البلديات والإسكان",
        requiredUnitTypes: ["SHOP" as const],
      },
      {
        name: "شهادة سلامة الدفاع المدني",
        level: "PROPERTY" as const,
        leadDays: 90,
        defaultAuthority: "المديرية العامة للدفاع المدني",
        requiredAssetTypes: ["BUILDING" as const, "WAREHOUSE" as const, "REST_HOUSE" as const],
      },
      {
        name: "تأمين المبنى",
        level: "PROPERTY" as const,
        leadDays: 30,
        requiredAssetTypes: ["BUILDING" as const],
      },
      { name: "شهادة فحص المصاعد", level: "PROPERTY" as const, leadDays: 30 },
      {
        name: "عقد صيانة أنظمة الحريق",
        level: "PROPERTY" as const,
        leadDays: 30,
        requiredAssetTypes: ["BUILDING" as const, "WAREHOUSE" as const],
      },
      {
        name: "رخصة البناء",
        level: "PROPERTY" as const,
        expires: false,
        defaultAuthority: "البلدية",
        requiredAssetTypes: ["BUILDING" as const, "WAREHOUSE" as const],
      },
    ].map((t, i) => ({ organizationId: org.id, sortOrder: i + 1, ...t })),
  });

  // Decline alert thresholds: the starting values agreed on 19 December 2026.
  await db.declineThreshold.createMany({ data: startingThresholds(org.id) });
  // Scenario settings: 8% a year over 5 years, agreed on 19 December 2026.
  await db.scenarioSetting.createMany({ data: startingScenarioSettings(org.id) });

  // Fee parameters. These are demo values to be confirmed before the pilot.
  const effectiveFrom = new Date("2026-01-01");
  await db.feeParameter.createMany({
    data: [
      ...[
        [1, "10"],
        [2, "7.5"],
        [3, "5"],
        [4, "2.5"],
        [5, "0"],
      ].map(([category, rate]) => ({
        organizationId: org.id,
        key: "WHITE_LAND_RATE" as const,
        priorityCategory: category as number,
        value: rate as string,
        effectiveFrom,
      })),
      {
        organizationId: org.id,
        key: "WHITE_LAND_THRESHOLD_SQM" as const,
        value: "5000",
        effectiveFrom,
      },
      {
        organizationId: org.id,
        key: "LEGAL_VACANCY_MONTHS" as const,
        value: "6",
        effectiveFrom,
      },
      {
        organizationId: org.id,
        key: "VACANT_FEE_RATE" as const,
        value: "0",
        isEstimate: true,
        effectiveFrom,
        note: "Not announced yet. Placeholder until the rate is published.",
      },
    ],
  });

  // The starting classification rules (decided 16 December 2026), in Arabic.
  await db.classificationRule.createMany({
    data: STARTING_RULES.map((r) => ({
      organizationId: org.id,
      priority: r.priority,
      name: r.name.ar,
      condition: r.condition,
      status: r.status,
      proposedAction: r.proposedAction.ar,
      effectiveFrom,
    })),
  });

  return { org, owner };
}

async function main() {
  const ifEmpty = process.argv.includes("--if-empty");
  if (ifEmpty && (await db.organization.count()) > 0) {
    console.log("Seed skipped: database already has data.");
    return;
  }
  if (!ifEmpty) {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_DB_RESET !== "true") {
      throw new Error("Refusing to wipe a production database. Use --if-empty.");
    }
    await wipe();
  }

  const passwordHash = await hashPassword(PASSWORD);
  await seedOrganization("a", passwordHash);
  await seedOrganization("b", passwordHash);
  console.log("Seed complete: organizations A and B, users <role>.<a|b>@example.test");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
