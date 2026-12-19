-- After-pilot item 11, step 1: short-term rental units and their bookings.

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('CONFIRMED', 'CANCELLED');

-- CreateTable
CREATE TABLE "ShortTermPeriod" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShortTermPeriod_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ShortTermPeriod_dates_check" CHECK ("endDate" IS NULL OR "endDate" > "startDate")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "checkIn" DATE NOT NULL,
    "checkOut" DATE NOT NULL,
    "grossAmount" DECIMAL(14,2) NOT NULL,
    "commission" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Booking_check" CHECK (
        "checkOut" > "checkIn" AND "grossAmount" >= 0 AND "commission" >= 0
    )
);

-- AlterTable: an expense may belong to one unit (a short-term apartment's cleaning, for example).
ALTER TABLE "Expense" ADD COLUMN "unitId" TEXT;

-- CreateIndex
CREATE INDEX "ShortTermPeriod_organizationId_idx" ON "ShortTermPeriod"("organizationId");
CREATE INDEX "ShortTermPeriod_unitId_idx" ON "ShortTermPeriod"("unitId");
-- At most one open period per unit.
CREATE UNIQUE INDEX "ShortTermPeriod_unitId_open_key" ON "ShortTermPeriod"("unitId") WHERE "endDate" IS NULL;
CREATE INDEX "Booking_organizationId_idx" ON "Booking"("organizationId");
CREATE INDEX "Booking_unitId_checkIn_idx" ON "Booking"("unitId", "checkIn");
-- The same booking uploaded again replaces the earlier row.
CREATE UNIQUE INDEX "Booking_organizationId_platform_reference_key" ON "Booking"("organizationId", "platform", "reference");
CREATE INDEX "Expense_unitId_idx" ON "Expense"("unitId");

-- AddForeignKey
ALTER TABLE "ShortTermPeriod" ADD CONSTRAINT "ShortTermPeriod_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ShortTermPeriod" ADD CONSTRAINT "ShortTermPeriod_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ShortTermPeriod" ADD CONSTRAINT "ShortTermPeriod_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ShortTermPeriod" ADD CONSTRAINT "ShortTermPeriod_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
