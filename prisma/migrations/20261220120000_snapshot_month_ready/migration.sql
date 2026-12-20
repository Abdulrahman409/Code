-- A month is marked ready only after all its rows are written.
ALTER TABLE "SnapshotMonth" ADD COLUMN "ready" BOOLEAN NOT NULL DEFAULT false;
-- Every month frozen before this change is complete.
UPDATE "SnapshotMonth" SET "ready" = true;
