-- AlterEnum
ALTER TYPE "AssetType" ADD VALUE 'REST_HOUSE';

-- AlterEnum
ALTER TYPE "UnitType" ADD VALUE 'WHOLE_PROPERTY';

-- CreateTable
CREATE TABLE "RestHouseDetails" (
    "assetId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "marketValue" DECIMAL(14,2),

    CONSTRAINT "RestHouseDetails_pkey" PRIMARY KEY ("assetId")
);

-- CreateIndex
CREATE INDEX "RestHouseDetails_organizationId_idx" ON "RestHouseDetails"("organizationId");

-- AddForeignKey
ALTER TABLE "RestHouseDetails" ADD CONSTRAINT "RestHouseDetails_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RestHouseDetails" ADD CONSTRAINT "RestHouseDetails_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

