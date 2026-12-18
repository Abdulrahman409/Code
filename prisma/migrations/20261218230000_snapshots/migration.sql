-- CreateTable
CREATE TABLE "SnapshotMonth" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "rebuilt" BOOLEAN NOT NULL DEFAULT false,
    "frozenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SnapshotMonth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetMonth" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "snapshotMonthId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "assetId" TEXT NOT NULL,
    "assetType" "AssetType" NOT NULL,
    "district" TEXT,
    "ownerId" TEXT NOT NULL,
    "agentId" TEXT,
    "rentDue" DECIMAL(14,2) NOT NULL,
    "rentCollected" DECIMAL(14,2) NOT NULL,
    "unitCount" INTEGER NOT NULL,
    "letUnitCount" INTEGER NOT NULL,
    "arrearsUpTo90" DECIMAL(14,2) NOT NULL,
    "arrearsUpTo365" DECIMAL(14,2) NOT NULL,
    "arrearsOver365" DECIMAL(14,2) NOT NULL,
    "whiteLandFee" DECIMAL(14,2) NOT NULL,
    "vacantFee" DECIMAL(14,2) NOT NULL,
    "incomeInMonth" DECIMAL(14,2) NOT NULL,
    "expensesInMonth" DECIMAL(14,2) NOT NULL,
    "netIncome12" DECIMAL(14,2) NOT NULL,
    "marketValue" DECIMAL(14,2),
    "purchasePrice" DECIMAL(14,2),

    CONSTRAINT "AssetMonth_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SnapshotMonth_organizationId_month_key" ON "SnapshotMonth"("organizationId", "month");

-- CreateIndex
CREATE INDEX "AssetMonth_organizationId_month_idx" ON "AssetMonth"("organizationId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "AssetMonth_assetId_month_key" ON "AssetMonth"("assetId", "month");

-- AddForeignKey
ALTER TABLE "SnapshotMonth" ADD CONSTRAINT "SnapshotMonth_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetMonth" ADD CONSTRAINT "AssetMonth_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetMonth" ADD CONSTRAINT "AssetMonth_snapshotMonthId_fkey" FOREIGN KEY ("snapshotMonthId") REFERENCES "SnapshotMonth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetMonth" ADD CONSTRAINT "AssetMonth_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

