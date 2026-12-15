-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "returnReason" TEXT,
ADD COLUMN     "returnedAt" TIMESTAMP(3),
ADD COLUMN     "returnedById" TEXT,
ADD COLUMN     "submittedAt" TIMESTAMP(3),
ADD COLUMN     "submittedById" TEXT;

-- CreateIndex
CREATE INDEX "Asset_organizationId_reviewStatus_idx" ON "Asset"("organizationId", "reviewStatus");

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_returnedById_fkey" FOREIGN KEY ("returnedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Assets already waiting for review: use their last update as the time they were sent.
UPDATE "Asset" SET "submittedAt" = "updatedAt" WHERE "reviewStatus" = 'PENDING' AND "submittedAt" IS NULL;
