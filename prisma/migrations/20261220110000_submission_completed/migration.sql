-- An entry from the phone counts as arrived only once all of it is saved.
ALTER TABLE "Submission" ADD COLUMN "completedAt" TIMESTAMP(3);

-- Entries that arrived before this column existed are complete.
UPDATE "Submission" SET "completedAt" = "createdAt" WHERE "assetId" IS NOT NULL;
