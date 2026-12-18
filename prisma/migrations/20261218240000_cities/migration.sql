-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "city" TEXT NOT NULL DEFAULT 'riyadh';

-- AlterTable
ALTER TABLE "AssetMonth" ADD COLUMN     "city" TEXT NOT NULL DEFAULT 'riyadh';

-- AlterTable
ALTER TABLE "FeeParameter" ADD COLUMN     "city" TEXT NOT NULL DEFAULT 'riyadh';


-- Fee values are looked up by city.
CREATE INDEX "FeeParameter_organizationId_city_key_idx" ON "FeeParameter"("organizationId", "city", "key");

-- Every existing property became Riyadh in one step (decided 18 December 2026),
-- recorded in the change history like any other correction.
INSERT INTO "AuditLog" ("id", "organizationId", "userId", "action", "entity", "entityId", "before", "after")
SELECT 'mig-city-' || a."id", a."organizationId", NULL, 'UPDATE', 'Asset', a."id",
       jsonb_build_object('id', a."id", 'code', a."code", 'city', NULL),
       jsonb_build_object('id', a."id", 'code', a."code", 'city', 'riyadh')
  FROM "Asset" a;
