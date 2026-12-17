-- Company logo shown to the organization's users (after-pilot item 4).
ALTER TABLE "Organization" ADD COLUMN "logo" BYTEA,
ADD COLUMN "logoMime" TEXT,
ADD COLUMN "logoUpdatedAt" TIMESTAMP(3);
