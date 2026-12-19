-- CreateEnum
CREATE TYPE "DeclineKey" AS ENUM ('COLLECTION_RATE_POINTS', 'OCCUPANCY_POINTS', 'ARREARS_RISE_PERCENT', 'ARREARS_RISE_MIN_SAR', 'NET_INCOME_DROP_PERCENT');

-- CreateTable
CREATE TABLE "DeclineThreshold" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "key" "DeclineKey" NOT NULL,
    "value" DECIMAL(14,4) NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeclineThreshold_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeclineThreshold_value_check" CHECK ("value" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "DeclineThreshold_organizationId_key_effectiveFrom_key" ON "DeclineThreshold"("organizationId", "key", "effectiveFrom");

-- AddForeignKey
ALTER TABLE "DeclineThreshold" ADD CONSTRAINT "DeclineThreshold_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Starting values agreed on 19 December 2026, for every company that exists,
-- in force from 1 January 2026 so they cover every frozen month.
INSERT INTO "DeclineThreshold" ("id", "organizationId", "key", "value", "effectiveFrom", "note", "updatedAt")
SELECT 'dt_' || md5(o.id || v.key), o.id, v.key::"DeclineKey", v.value, DATE '2026-01-01', NULL, CURRENT_TIMESTAMP
  FROM "Organization" o
  CROSS JOIN (VALUES
    ('COLLECTION_RATE_POINTS', 10),
    ('OCCUPANCY_POINTS', 10),
    ('ARREARS_RISE_PERCENT', 25),
    ('ARREARS_RISE_MIN_SAR', 1000),
    ('NET_INCOME_DROP_PERCENT', 10)
  ) AS v(key, value);
