-- After-pilot item 11, step 2: booking statements uploaded by the manager.

-- CreateTable
CREATE TABLE "StatementBatch" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileKind" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "checksumSha256" TEXT NOT NULL,
    "fileRemoved" BOOLEAN NOT NULL DEFAULT false,
    "sheetName" TEXT,
    "headerRow" INTEGER NOT NULL DEFAULT 0,
    "columns" JSONB NOT NULL,
    "statuses" JSONB NOT NULL,
    "defaultPlatform" TEXT,
    "status" "ImportStatus" NOT NULL DEFAULT 'PREVIEW',
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),

    CONSTRAINT "StatementBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatementMapping" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "columns" JSONB NOT NULL,
    "statuses" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StatementMapping_pkey" PRIMARY KEY ("id")
);

-- AlterTable: the upload that last saved the booking.
ALTER TABLE "Booking" ADD COLUMN "batchId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "StatementBatch_storageKey_key" ON "StatementBatch"("storageKey");
CREATE INDEX "StatementBatch_organizationId_createdAt_idx" ON "StatementBatch"("organizationId", "createdAt");
CREATE UNIQUE INDEX "StatementMapping_organizationId_key" ON "StatementMapping"("organizationId");
CREATE INDEX "Booking_batchId_idx" ON "Booking"("batchId");

-- AddForeignKey
ALTER TABLE "StatementBatch" ADD CONSTRAINT "StatementBatch_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StatementBatch" ADD CONSTRAINT "StatementBatch_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StatementMapping" ADD CONSTRAINT "StatementMapping_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "StatementBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
