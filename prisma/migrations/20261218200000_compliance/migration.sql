
-- CreateEnum
CREATE TYPE "DocumentLevel" AS ENUM ('PROPERTY', 'UNIT');

-- AlterEnum
ALTER TYPE "AttachmentKind" ADD VALUE 'COMPLIANCE';

-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "complianceDocumentId" TEXT;

-- CreateTable
CREATE TABLE "DocumentType" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" "DocumentLevel" NOT NULL,
    "expires" BOOLEAN NOT NULL DEFAULT true,
    "leadDays" INTEGER NOT NULL DEFAULT 30,
    "defaultAuthority" TEXT,
    "requiredAssetTypes" "AssetType"[],
    "requiredUnitTypes" "UnitType"[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComplianceDocument" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "unitId" TEXT,
    "documentTypeId" TEXT NOT NULL,
    "number" TEXT,
    "authority" TEXT,
    "issueDate" DATE,
    "expiryDate" DATE,
    "note" TEXT,
    "renewalAppliedAt" DATE,
    "renewalNote" TEXT,
    "replacedById" TEXT,
    "replacedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ComplianceDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DocumentType_organizationId_idx" ON "DocumentType"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentType_organizationId_name_key" ON "DocumentType"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ComplianceDocument_replacedById_key" ON "ComplianceDocument"("replacedById");

-- CreateIndex
CREATE INDEX "ComplianceDocument_organizationId_idx" ON "ComplianceDocument"("organizationId");

-- CreateIndex
CREATE INDEX "ComplianceDocument_assetId_idx" ON "ComplianceDocument"("assetId");

-- CreateIndex
CREATE INDEX "ComplianceDocument_unitId_idx" ON "ComplianceDocument"("unitId");

-- CreateIndex
CREATE INDEX "ComplianceDocument_documentTypeId_idx" ON "ComplianceDocument"("documentTypeId");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_complianceDocumentId_fkey" FOREIGN KEY ("complianceDocumentId") REFERENCES "ComplianceDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentType" ADD CONSTRAINT "DocumentType_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplianceDocument" ADD CONSTRAINT "ComplianceDocument_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplianceDocument" ADD CONSTRAINT "ComplianceDocument_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplianceDocument" ADD CONSTRAINT "ComplianceDocument_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplianceDocument" ADD CONSTRAINT "ComplianceDocument_documentTypeId_fkey" FOREIGN KEY ("documentTypeId") REFERENCES "DocumentType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplianceDocument" ADD CONSTRAINT "ComplianceDocument_replacedById_fkey" FOREIGN KEY ("replacedById") REFERENCES "ComplianceDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComplianceDocument" ADD CONSTRAINT "ComplianceDocument_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

