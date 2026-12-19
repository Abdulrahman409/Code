-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "shareTotal" INTEGER CHECK ("shareTotal" >= 2);

-- CreateTable
CREATE TABLE "AssetShare" (
    "organizationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "parts" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssetShare_pkey" PRIMARY KEY ("assetId","ownerId"),
    CONSTRAINT "AssetShare_parts_check" CHECK ("parts" >= 1)
);

-- CreateIndex
CREATE INDEX "AssetShare_organizationId_ownerId_idx" ON "AssetShare"("organizationId", "ownerId");

-- AddForeignKey
ALTER TABLE "AssetShare" ADD CONSTRAINT "AssetShare_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetShare" ADD CONSTRAINT "AssetShare_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetShare" ADD CONSTRAINT "AssetShare_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Owner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
