-- AlterTable
ALTER TABLE "Doc" ADD COLUMN     "placedSectionId" TEXT,
ADD COLUMN     "rulesKey" TEXT;

-- CreateIndex
CREATE INDEX "Doc_userId_rulesKey_idx" ON "Doc"("userId", "rulesKey");
