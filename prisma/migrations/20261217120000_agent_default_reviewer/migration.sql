-- AlterTable
ALTER TABLE "Agent" ADD COLUMN "defaultReviewerId" TEXT;

-- CreateIndex
CREATE INDEX "Agent_defaultReviewerId_idx" ON "Agent"("defaultReviewerId");

-- AddForeignKey
ALTER TABLE "Agent" ADD CONSTRAINT "Agent_defaultReviewerId_fkey" FOREIGN KEY ("defaultReviewerId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
