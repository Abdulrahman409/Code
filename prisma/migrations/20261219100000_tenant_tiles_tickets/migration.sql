-- CreateEnum
CREATE TYPE "TenantCategory" AS ENUM ('ELECTRICAL', 'PLUMBING', 'AC', 'STRUCTURAL', 'CLEANING', 'OTHER');

-- AlterTable
ALTER TABLE "MaintenanceRequest" ADD COLUMN     "category" "TenantCategory",
ADD COLUMN     "reporterName" TEXT,
ADD COLUMN     "ticketNumber" TEXT;

-- CreateTable
CREATE TABLE "TenantTile" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "category" "TenantCategory" NOT NULL,
    "jobTypeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantTile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketCounter" (
    "organizationId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "TicketCounter_pkey" PRIMARY KEY ("organizationId","year")
);

-- CreateIndex
CREATE UNIQUE INDEX "TenantTile_organizationId_category_key" ON "TenantTile"("organizationId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "MaintenanceRequest_organizationId_ticketNumber_key" ON "MaintenanceRequest"("organizationId", "ticketNumber");

-- AddForeignKey
ALTER TABLE "TenantTile" ADD CONSTRAINT "TenantTile_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantTile" ADD CONSTRAINT "TenantTile_jobTypeId_fkey" FOREIGN KEY ("jobTypeId") REFERENCES "JobType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketCounter" ADD CONSTRAINT "TicketCounter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Ticket numbers (design gaps D18): "MT-<year>-<0001>", counting up per
-- company and restarting each January, Riyadh time. The database sets the
-- number on insert so every way of adding a request gets one, and keeps it
-- unchanged afterwards.

-- Number the requests that already exist, oldest first.
WITH numbered AS (
  SELECT id, "organizationId",
         EXTRACT(YEAR FROM ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Riyadh')::int AS yr,
         ROW_NUMBER() OVER (
           PARTITION BY "organizationId",
             EXTRACT(YEAR FROM ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Riyadh')
           ORDER BY "createdAt", id
         ) AS n
    FROM "MaintenanceRequest"
)
UPDATE "MaintenanceRequest" m
   SET "ticketNumber" = 'MT-' || numbered.yr || '-' || LPAD(numbered.n::text, 4, '0')
  FROM numbered
 WHERE m.id = numbered.id;

INSERT INTO "TicketCounter" ("organizationId", "year", "last")
SELECT "organizationId", SPLIT_PART("ticketNumber", '-', 2)::int, MAX(SPLIT_PART("ticketNumber", '-', 3)::int)
  FROM "MaintenanceRequest"
 GROUP BY "organizationId", SPLIT_PART("ticketNumber", '-', 2);

CREATE FUNCTION maintenance_ticket_number() RETURNS trigger AS $$
DECLARE
  yr int;
  n int;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW."ticketNumber" := OLD."ticketNumber";
    RETURN NEW;
  END IF;
  yr := EXTRACT(YEAR FROM (COALESCE(NEW."createdAt", now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Riyadh')::int;
  INSERT INTO "TicketCounter" ("organizationId", "year", "last")
  VALUES (NEW."organizationId", yr, 1)
  ON CONFLICT ("organizationId", "year") DO UPDATE SET "last" = "TicketCounter"."last" + 1
  RETURNING "last" INTO n;
  NEW."ticketNumber" := 'MT-' || yr || '-' || LPAD(n::text, 4, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER maintenance_ticket_number
  BEFORE INSERT OR UPDATE ON "MaintenanceRequest"
  FOR EACH ROW EXECUTE FUNCTION maintenance_ticket_number();
