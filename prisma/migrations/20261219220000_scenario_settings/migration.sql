-- CreateEnum
CREATE TYPE "ScenarioKey" AS ENUM ('DISCOUNT_RATE_PERCENT', 'HORIZON_YEARS');

-- CreateTable
CREATE TABLE "ScenarioSetting" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "key" "ScenarioKey" NOT NULL,
    "value" DECIMAL(14,4) NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScenarioSetting_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ScenarioSetting_value_check" CHECK ("value" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "ScenarioSetting_organizationId_key_effectiveFrom_key" ON "ScenarioSetting"("organizationId", "key", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "ScenarioSetting" ADD CONSTRAINT "ScenarioSetting_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Starting values agreed on 19 December 2026 (8% a year over 5 years), for
-- every company that exists, in force from 1 January 2026.
INSERT INTO "ScenarioSetting" ("id", "organizationId", "key", "value", "effectiveFrom", "updatedAt")
SELECT 'ss_' || md5(o.id || v.key), o.id, v.key::"ScenarioKey", v.value, DATE '2026-01-01', CURRENT_TIMESTAMP
  FROM "Organization" o
  CROSS JOIN (VALUES ('DISCOUNT_RATE_PERCENT', 8), ('HORIZON_YEARS', 5)) AS v(key, value);
