-- AlterTable
ALTER TABLE "HealthDiaryEntry" ADD COLUMN     "conditionId" TEXT;

-- AlterTable
ALTER TABLE "IllnessEpisode" ADD COLUMN     "conditionId" TEXT;

-- AlterTable
ALTER TABLE "MedicalAppointment" ADD COLUMN     "conditionId" TEXT;

-- AlterTable
ALTER TABLE "MedicalExam" ADD COLUMN     "appointmentId" TEXT,
ADD COLUMN     "bodyArea" TEXT,
ADD COLUMN     "conditionId" TEXT,
ADD COLUMN     "illnessId" TEXT,
ADD COLUMN     "requestedBy" TEXT,
ADD COLUMN     "scheduledAt" TIMESTAMP(3),
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'DONE',
ALTER COLUMN "date" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Vaccine" ADD COLUMN     "administeredBy" TEXT,
ADD COLUMN     "dueDate" DATE,
ADD COLUMN     "dueSource" TEXT,
ADD COLUMN     "lot" TEXT,
ADD COLUMN     "place" TEXT,
ADD COLUMN     "reaction" TEXT,
ADD COLUMN     "site" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'TAKEN',
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "date" DROP NOT NULL;

-- O próximo reforço de uma dose passa a ser uma dose marcada (PLANNED) com essa data recomendada.
INSERT INTO "Vaccine" ("id", "userId", "name", "status", "dueDate", "dueSource", "dose", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "userId", "name", 'PLANNED', "nextDueDate", NULL, 'Reforço', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Vaccine"
WHERE "nextDueDate" IS NOT NULL;

ALTER TABLE "Vaccine" DROP COLUMN "nextDueDate";

-- CreateTable
CREATE TABLE "HealthFile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "thumbPath" TEXT,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "originalName" TEXT,
    "caption" TEXT,
    "takenOn" DATE,
    "examId" TEXT,
    "vaccineId" TEXT,
    "illnessId" TEXT,
    "conditionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HealthFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HealthFile_userId_createdAt_idx" ON "HealthFile"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Vaccine_userId_name_idx" ON "Vaccine"("userId", "name");

-- AddForeignKey
ALTER TABLE "HealthDiaryEntry" ADD CONSTRAINT "HealthDiaryEntry_conditionId_fkey" FOREIGN KEY ("conditionId") REFERENCES "HealthCondition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicalAppointment" ADD CONSTRAINT "MedicalAppointment_conditionId_fkey" FOREIGN KEY ("conditionId") REFERENCES "HealthCondition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicalExam" ADD CONSTRAINT "MedicalExam_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "MedicalAppointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicalExam" ADD CONSTRAINT "MedicalExam_conditionId_fkey" FOREIGN KEY ("conditionId") REFERENCES "HealthCondition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicalExam" ADD CONSTRAINT "MedicalExam_illnessId_fkey" FOREIGN KEY ("illnessId") REFERENCES "IllnessEpisode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IllnessEpisode" ADD CONSTRAINT "IllnessEpisode_conditionId_fkey" FOREIGN KEY ("conditionId") REFERENCES "HealthCondition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthFile" ADD CONSTRAINT "HealthFile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthFile" ADD CONSTRAINT "HealthFile_examId_fkey" FOREIGN KEY ("examId") REFERENCES "MedicalExam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthFile" ADD CONSTRAINT "HealthFile_vaccineId_fkey" FOREIGN KEY ("vaccineId") REFERENCES "Vaccine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthFile" ADD CONSTRAINT "HealthFile_illnessId_fkey" FOREIGN KEY ("illnessId") REFERENCES "IllnessEpisode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthFile" ADD CONSTRAINT "HealthFile_conditionId_fkey" FOREIGN KEY ("conditionId") REFERENCES "HealthCondition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
