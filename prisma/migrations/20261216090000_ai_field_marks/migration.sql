-- CreateTable
CREATE TABLE "AiFieldMark" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "attachmentId" TEXT NOT NULL,
    "kind" "AttachmentKind" NOT NULL,
    "field" TEXT NOT NULL,
    "confidence" DECIMAL(5,4) NOT NULL,
    "lowConfidence" BOOLEAN NOT NULL,
    "correct" BOOLEAN NOT NULL,
    "markedById" TEXT NOT NULL,
    "markedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiFieldMark_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiFieldMark_organizationId_idx" ON "AiFieldMark"("organizationId");

-- CreateIndex
CREATE INDEX "AiFieldMark_submissionId_idx" ON "AiFieldMark"("submissionId");

-- CreateIndex
CREATE UNIQUE INDEX "AiFieldMark_attachmentId_field_key" ON "AiFieldMark"("attachmentId", "field");

-- AddForeignKey
ALTER TABLE "AiFieldMark" ADD CONSTRAINT "AiFieldMark_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiFieldMark" ADD CONSTRAINT "AiFieldMark_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiFieldMark" ADD CONSTRAINT "AiFieldMark_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "Attachment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiFieldMark" ADD CONSTRAINT "AiFieldMark_markedById_fkey" FOREIGN KEY ("markedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

