/**
 * A fuller invented portfolio for demos and screenshots, added on top of the
 * seed in organization A. Every name, deed, tenant and figure is made up.
 * Use it only on a demo or test database, never on one with real data:
 * assets are never deleted, so what it adds stays.
 *
 *   npx tsx prisma/showcase.ts
 *
 * Adds land in several priority zones, a warehouse, two buildings and two
 * rest houses, with units, leases, a year of payments (some late) and
 * vacancies, so the dashboards, fees and lists have something to show.
 * Running it twice changes nothing.
 */
import "dotenv/config";
import { rootDb as db } from "../src/lib/db/client";
import type { PaymentFrequency, UnitType } from "../src/generated/prisma/enums";

const TODAY = new Date();
const MONTHS: Record<PaymentFrequency, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMI_ANNUAL: 6,
  ANNUAL: 12,
};

type UnitSpec = {
  code: string;
  type: UnitType;
  area: string;
  lease?: {
    tenant: string;
    start: string;
    rent: number;
    every: PaymentFrequency;
    /** How many of the latest past-due payments are still unpaid. */
    unpaid?: number;
  };
  vacantSince?: string;
};

type AssetSpec = {
  code: string;
  type: "LAND" | "WAREHOUSE" | "BUILDING" | "REST_HOUSE";
  /** City id from src/lib/cities/list.ts. Riyadh when left out. */
  city?: string;
  district: string;
  lat: string;
  lng: string;
  area: string;
  approved?: boolean;
  /** zone is the white land category; null where the city has no rates yet. */
  land?: { zone: number | null; pricePerSqm: string; use: string };
  value?: string;
  floors?: number;
  units?: UnitSpec[];
};

const ASSETS: AssetSpec[] = [
  {
    code: "A-LND-002",
    type: "LAND",
    district: "الملقا",
    lat: "24.812300",
    lng: "46.598400",
    area: "8400.00",
    land: { zone: 1, pricePerSqm: "2200.00", use: "commercial" },
  },
  {
    code: "A-LND-003",
    type: "LAND",
    district: "القيروان",
    lat: "24.842000",
    lng: "46.570500",
    area: "3200.00",
    land: { zone: 2, pricePerSqm: "1700.00", use: "residential" },
  },
  {
    code: "A-LND-004",
    type: "LAND",
    district: "الرمال",
    lat: "24.879900",
    lng: "46.843000",
    area: "12000.00",
    land: { zone: 3, pricePerSqm: "900.00", use: "residential" },
  },
  {
    code: "A-LND-005",
    type: "LAND",
    district: "بنبان",
    lat: "25.012000",
    lng: "46.530000",
    area: "25000.00",
    land: { zone: 5, pricePerSqm: "350.00", use: "agricultural" },
  },
  {
    code: "A-WHS-002",
    type: "WAREHOUSE",
    district: "المصانع",
    lat: "24.585000",
    lng: "46.762000",
    area: "5200.00",
    value: "9800000.00",
    units: [
      {
        code: "W1",
        type: "SUB_WAREHOUSE",
        area: "1300.00",
        lease: {
          tenant: "شركة السدرة الوهمية للتخزين",
          start: "2026-01-01",
          rent: 156000,
          every: "QUARTERLY",
        },
      },
      {
        code: "W2",
        type: "SUB_WAREHOUSE",
        area: "1300.00",
        lease: {
          tenant: "مؤسسة الأفق التجريبية للتجارة",
          start: "2026-01-01",
          rent: 150000,
          every: "QUARTERLY",
          unpaid: 2,
        },
      },
      {
        code: "W3",
        type: "SUB_WAREHOUSE",
        area: "1300.00",
        lease: {
          tenant: "شركة رمال الاختبار للتجارة",
          start: "2026-02-01",
          rent: 144000,
          every: "SEMI_ANNUAL",
        },
      },
      { code: "W4", type: "SUB_WAREHOUSE", area: "1300.00", vacantSince: "2026-05-01" },
    ],
  },
  {
    code: "A-BLD-002",
    type: "BUILDING",
    district: "الياسمين",
    lat: "24.823500",
    lng: "46.640800",
    area: "900.00",
    value: "18500000.00",
    floors: 3,
    units: [
      ...["101", "102", "103", "201", "202", "203"].map((code, i) => ({
        code,
        type: "APARTMENT" as UnitType,
        area: "160.00",
        lease: {
          tenant: `مستأجر وهمي ${i + 1}`,
          start: "2026-01-01",
          rent: 54000,
          every: "MONTHLY" as PaymentFrequency,
          unpaid: i === 4 ? 1 : 0,
        },
      })),
      { code: "301", type: "APARTMENT", area: "160.00", vacantSince: "2026-10-01" },
      {
        code: "302",
        type: "APARTMENT",
        area: "160.00",
        lease: { tenant: "مستأجر وهمي 7", start: "2026-03-01", rent: 57000, every: "SEMI_ANNUAL" },
      },
    ],
  },
  {
    code: "A-BLD-003",
    type: "BUILDING",
    district: "الملز",
    lat: "24.663000",
    lng: "46.735000",
    area: "750.00",
    value: "11200000.00",
    floors: 2,
    units: [
      {
        code: "S1",
        type: "SHOP",
        area: "80.00",
        lease: {
          tenant: "مؤسسة الضياء الوهمية",
          start: "2026-01-01",
          rent: 70000,
          every: "SEMI_ANNUAL",
        },
      },
      {
        code: "S2",
        type: "SHOP",
        area: "80.00",
        lease: {
          tenant: "مؤسسة النسيم للاختبار",
          start: "2026-01-01",
          rent: 66000,
          every: "QUARTERLY",
          unpaid: 3,
        },
      },
      { code: "S3", type: "SHOP", area: "80.00", vacantSince: "2025-11-01" },
      {
        code: "101",
        type: "OFFICE",
        area: "220.00",
        lease: {
          tenant: "شركة الربوة الوهمية",
          start: "2026-04-01",
          rent: 96000,
          every: "QUARTERLY",
        },
      },
      { code: "102", type: "OFFICE", area: "220.00", vacantSince: "2026-02-01" },
    ],
  },
  {
    code: "A-RST-001",
    type: "REST_HOUSE",
    district: "العمارية",
    lat: "24.812000",
    lng: "46.425000",
    area: "4500.00",
    value: "3900000.00",
    units: [
      {
        code: "1",
        type: "WHOLE_PROPERTY",
        area: "4500.00",
        lease: { tenant: "مستأجر وهمي 8", start: "2026-01-15", rent: 120000, every: "ANNUAL" },
      },
    ],
  },
  {
    code: "A-RST-002",
    type: "REST_HOUSE",
    district: "الثمامة",
    lat: "25.065000",
    lng: "46.770000",
    area: "6000.00",
    value: "4600000.00",
    approved: false,
    units: [{ code: "1", type: "WHOLE_PROPERTY", area: "6000.00", vacantSince: "2026-06-01" }],
  },
  // Jeddah and Dammam have no fee values yet, so these show as "no rates yet".
  {
    code: "A-LND-006",
    type: "LAND",
    city: "jeddah",
    district: "أبحر الشمالية",
    lat: "21.765000",
    lng: "39.115000",
    area: "6000.00",
    land: { zone: null, pricePerSqm: "1800.00", use: "residential" },
  },
  {
    code: "A-LND-007",
    type: "LAND",
    city: "dammam",
    district: "الفيصلية",
    lat: "26.385000",
    lng: "50.065000",
    area: "4500.00",
    land: { zone: null, pricePerSqm: "1200.00", use: "commercial" },
  },
  {
    code: "A-WHS-003",
    type: "WAREHOUSE",
    city: "dammam",
    district: "المدينة الصناعية الثانية",
    lat: "26.320000",
    lng: "50.120000",
    area: "3000.00",
    value: "5400000.00",
    units: [
      {
        code: "W1",
        type: "SUB_WAREHOUSE",
        area: "1500.00",
        lease: { tenant: "مستأجر وهمي 9", start: "2026-02-01", rent: 180000, every: "QUARTERLY" },
      },
      { code: "W2", type: "SUB_WAREHOUSE", area: "1500.00", vacantSince: "2026-04-01" },
    ],
  },
  {
    code: "A-BLD-004",
    type: "BUILDING",
    city: "jeddah",
    district: "الروضة",
    lat: "21.560000",
    lng: "39.160000",
    area: "600.00",
    value: "8700000.00",
    floors: 2,
    units: [
      ...["101", "102", "201"].map((code, i) => ({
        code,
        type: "APARTMENT" as UnitType,
        area: "140.00",
        lease: {
          tenant: `مستأجر وهمي ${10 + i}`,
          start: "2026-04-01",
          rent: 48000,
          every: "MONTHLY" as PaymentFrequency,
        },
      })),
      { code: "202", type: "APARTMENT", area: "140.00", vacantSince: "2026-08-01" },
    ],
  },
];

function addMonths(d: Date, n: number) {
  const x = new Date(d);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x;
}

async function main() {
  const org = await db.organization.findFirst({ where: { name: "المؤسسة التجريبية A" } });
  if (!org) throw new Error("Run the seed first: organization A is missing.");
  // Add only the assets that are not there yet, so a demo made before a new
  // showcase asset was added picks it up on the next run.
  const existing = new Set(
    (
      await db.asset.findMany({
        where: { organizationId: org.id, code: { in: ASSETS.map((a) => a.code) } },
        select: { code: true },
      })
    ).map((a) => a.code),
  );
  const toAdd = ASSETS.filter((a) => !existing.has(a.code));
  if (toAdd.length === 0) {
    console.log("Showcase data is already there. Nothing changed.");
    return;
  }
  const owner = await db.owner.findFirstOrThrow({ where: { organizationId: org.id } });
  const agents = await db.agent.findMany({
    where: { organizationId: org.id },
    orderBy: { name: "asc" },
  });
  const reviewer = await db.user.findFirstOrThrow({
    where: { organizationId: org.id, role: "REVIEWER" },
  });
  const agentUser = await db.user.findFirstOrThrow({
    where: { organizationId: org.id, role: "AGENT" },
  });

  for (const a of toAdd) {
    const i = ASSETS.indexOf(a);
    const approved = a.approved !== false;
    const asset = await db.asset.create({
      data: {
        organizationId: org.id,
        ownerId: owner.id,
        code: a.code,
        type: a.type,
        city: a.city ?? "riyadh",
        deedNumber: `DEMO-A-${9100 + i}`,
        district: a.district,
        latitude: a.lat,
        longitude: a.lng,
        areaSqm: a.area,
        agentId: agents[i % agents.length].id,
        reviewerId: reviewer.id,
        reviewStatus: approved ? "APPROVED" : "PENDING",
        approvedAt: approved ? new Date() : null,
        approvedById: approved ? reviewer.id : null,
        submittedAt: approved ? null : new Date(),
        submittedById: approved ? null : agentUser.id,
      },
    });
    const detail = { assetId: asset.id, organizationId: org.id };
    if (a.type === "LAND" && a.land) {
      await db.landDetails.create({
        data: {
          ...detail,
          use: a.land.use,
          insideUrbanBoundary: true,
          priorityCategory: a.land.zone,
          pricePerSqm: a.land.pricePerSqm,
          estimatedValue: (Number(a.area) * Number(a.land.pricePerSqm)).toFixed(2),
        },
      });
    } else if (a.type === "WAREHOUSE") {
      await db.warehouseDetails.create({
        data: {
          ...detail,
          numberOfUnits: a.units?.length ?? 0,
          leasableAreaSqm: a.area,
          marketValue: a.value,
        },
      });
    } else if (a.type === "BUILDING") {
      await db.buildingDetails.create({
        data: {
          ...detail,
          floors: a.floors,
          unitsCount: a.units?.length ?? 0,
          yearBuilt: 2016,
          marketValue: a.value,
        },
      });
    } else if (a.type === "REST_HOUSE") {
      await db.restHouseDetails.create({ data: { ...detail, marketValue: a.value } });
    }

    for (const u of a.units ?? []) {
      const unit = await db.unit.create({
        data: {
          organizationId: org.id,
          assetId: asset.id,
          code: u.code,
          type: u.type,
          areaSqm: u.area,
          occupancy: u.lease ? "OCCUPIED" : "VACANT",
          vacancyStartDate: u.vacantSince ? new Date(u.vacantSince) : null,
        },
      });
      if (!u.lease) continue;
      const start = new Date(`${u.lease.start}T00:00:00Z`);
      const end = new Date(addMonths(start, 12).getTime() - 86_400_000);
      const lease = await db.lease.create({
        data: {
          organizationId: org.id,
          unitId: unit.id,
          tenantName: u.lease.tenant,
          startDate: start,
          endDate: end,
          annualRent: u.lease.rent.toFixed(2),
          paymentFrequency: u.lease.every,
          ejarContractNumber: `DEMO-EJ-A-${unit.id.slice(-5)}`,
        },
      });
      const step = MONTHS[u.lease.every];
      const dues: Date[] = [];
      for (let d = start; d <= end; d = addMonths(d, step)) dues.push(d);
      const amount = ((u.lease.rent * step) / 12).toFixed(2);
      const past = dues.filter((d) => d <= TODAY);
      const unpaidFrom = past.length - (u.lease.unpaid ?? 0);
      await db.payment.createMany({
        data: dues.map((d, k) => {
          const paid = d <= TODAY && k < unpaidFrom;
          return {
            organizationId: org.id,
            leaseId: lease.id,
            dueDate: d,
            amountDue: amount,
            amountCollected: paid ? amount : "0.00",
            collectionDate: paid ? new Date(d.getTime() + 3 * 86_400_000) : null,
          };
        }),
      });
    }
  }
  console.log(`Showcase data added: ${toAdd.length} invented assets in organization A.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
