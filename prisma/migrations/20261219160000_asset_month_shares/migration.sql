-- Co-owned properties step 3: a frozen month keeps the deed's shares as they
-- stood when it was frozen, so a co-owner's past months split by the shares
-- of that month. NULL means the property was not co-owned (or the month was
-- frozen before shares were recorded).
ALTER TABLE "AssetMonth" ADD COLUMN "shareTotal" INTEGER;
ALTER TABLE "AssetMonth" ADD COLUMN "shareHolders" JSONB;
ALTER TABLE "AssetMonth" ADD CONSTRAINT "AssetMonth_shareTotal_check" CHECK ("shareTotal" IS NULL OR "shareTotal" >= 2);
