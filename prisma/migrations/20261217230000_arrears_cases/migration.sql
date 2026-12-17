-- CreateEnum
CREATE TYPE "CaseStage" AS ENUM ('OPEN', 'CONTACTED', 'PROMISE', 'NOTICE', 'CLOSED');

-- CreateEnum
CREATE TYPE "CaseCloseReason" AS ENUM ('PAID', 'INSTALMENTS', 'TENANT_LEFT', 'LEGAL');

-- CreateEnum
CREATE TYPE "ContactType" AS ENUM ('CALL', 'VISIT', 'MESSAGE', 'NOTICE');

-- AlterEnum
ALTER TYPE "AttachmentKind" ADD VALUE 'NOTICE';

-- AlterEnum
ALTER TYPE "SettingKey" ADD VALUE 'ARREARS_CASE_DAYS';

-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "caseContactId" TEXT;

-- CreateTable
CREATE TABLE "ArrearsCase" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "leaseId" TEXT NOT NULL,
    "stage" "CaseStage" NOT NULL DEFAULT 'OPEN',
    "openedAutomatically" BOOLEAN NOT NULL,
    "openedOn" DATE NOT NULL,
    "openedById" TEXT,
    "nextStep" TEXT,
    "nextStepDue" DATE,
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "closeReason" "CaseCloseReason",
    "closeNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArrearsCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaseContact" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "type" "ContactType" NOT NULL,
    "date" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "nextStep" TEXT,
    "nextStepDue" DATE,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CaseContact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ArrearsCase_organizationId_idx" ON "ArrearsCase"("organizationId");

-- CreateIndex
CREATE INDEX "ArrearsCase_leaseId_idx" ON "ArrearsCase"("leaseId");

-- CreateIndex
CREATE INDEX "ArrearsCase_assetId_idx" ON "ArrearsCase"("assetId");

-- CreateIndex
CREATE INDEX "CaseContact_organizationId_idx" ON "CaseContact"("organizationId");

-- CreateIndex
CREATE INDEX "CaseContact_caseId_date_idx" ON "CaseContact"("caseId", "date");

-- CreateIndex
CREATE INDEX "Attachment_caseContactId_idx" ON "Attachment"("caseContactId");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_caseContactId_fkey" FOREIGN KEY ("caseContactId") REFERENCES "CaseContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArrearsCase" ADD CONSTRAINT "ArrearsCase_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArrearsCase" ADD CONSTRAINT "ArrearsCase_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArrearsCase" ADD CONSTRAINT "ArrearsCase_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArrearsCase" ADD CONSTRAINT "ArrearsCase_openedById_fkey" FOREIGN KEY ("openedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArrearsCase" ADD CONSTRAINT "ArrearsCase_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseContact" ADD CONSTRAINT "CaseContact_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseContact" ADD CONSTRAINT "CaseContact_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "ArrearsCase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseContact" ADD CONSTRAINT "CaseContact_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseContact" ADD CONSTRAINT "CaseContact_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- At most one open case per lease.
CREATE UNIQUE INDEX "ArrearsCase_one_open_per_lease" ON "ArrearsCase"("leaseId") WHERE "closedAt" IS NULL;
