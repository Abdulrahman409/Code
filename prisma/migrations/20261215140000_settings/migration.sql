-- CreateEnum
CREATE TYPE "SettingKey" AS ENUM ('AI_LOW_CONFIDENCE_THRESHOLD');

-- CreateTable
CREATE TABLE "Setting" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "key" "SettingKey" NOT NULL,
    "value" DECIMAL(14,4) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Setting_organizationId_key_key" ON "Setting"("organizationId", "key");

-- AddForeignKey
ALTER TABLE "Setting" ADD CONSTRAINT "Setting_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- The 80% threshold decided on 15 December 2026, for organizations that already exist.
INSERT INTO "Setting" ("id", "organizationId", "key", "value", "updatedAt")
SELECT 'set_' || md5(random()::text || "id"), "id", 'AI_LOW_CONFIDENCE_THRESHOLD', 0.80, CURRENT_TIMESTAMP
FROM "Organization";
