-- CreateEnum
CREATE TYPE "ScenarioKind" AS ENUM ('KEEP', 'LEASE', 'RENOVATE', 'SELL');

-- CreateTable
CREATE TABLE "Scenario" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "kind" "ScenarioKind" NOT NULL,
    "name" TEXT NOT NULL,
    "rentGrowthPercent" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "annualExpenses" DECIMAL(14,2),
    "worksCost" DECIMAL(14,2),
    "worksMonths" INTEGER,
    "salePrice" DECIMAL(14,2),
    "sellingCosts" DECIMAL(14,2),
    "unitPlans" JSONB,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Scenario_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Scenario_money_check" CHECK (
        "rentGrowthPercent" >= 0
        AND ("annualExpenses" IS NULL OR "annualExpenses" >= 0)
        AND ("worksCost" IS NULL OR "worksCost" >= 0)
        AND ("worksMonths" IS NULL OR "worksMonths" >= 0)
        AND ("salePrice" IS NULL OR "salePrice" >= 0)
        AND ("sellingCosts" IS NULL OR "sellingCosts" >= 0)
    )
);

-- CreateTable
CREATE TABLE "ScenarioChoice" (
    "organizationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "scenarioId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScenarioChoice_pkey" PRIMARY KEY ("assetId","ownerId")
);

-- CreateIndex
CREATE INDEX "Scenario_organizationId_assetId_idx" ON "Scenario"("organizationId", "assetId");

-- One "keep as it is" record per property at most: it holds the manager's
-- changes to the starting point.
CREATE UNIQUE INDEX "Scenario_assetId_keep_key" ON "Scenario"("assetId") WHERE "kind" = 'KEEP';

-- CreateIndex
CREATE INDEX "ScenarioChoice_organizationId_ownerId_idx" ON "ScenarioChoice"("organizationId", "ownerId");

-- AddForeignKey
ALTER TABLE "Scenario" ADD CONSTRAINT "Scenario_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Scenario" ADD CONSTRAINT "Scenario_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Scenario" ADD CONSTRAINT "Scenario_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ScenarioChoice" ADD CONSTRAINT "ScenarioChoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ScenarioChoice" ADD CONSTRAINT "ScenarioChoice_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ScenarioChoice" ADD CONSTRAINT "ScenarioChoice_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ScenarioChoice" ADD CONSTRAINT "ScenarioChoice_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
