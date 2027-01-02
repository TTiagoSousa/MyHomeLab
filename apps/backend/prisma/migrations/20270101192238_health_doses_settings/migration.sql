-- AlterTable
ALTER TABLE "MedicalAppointment" ADD COLUMN     "durationMin" INTEGER;

-- AlterTable
ALTER TABLE "Medication" ADD COLUMN     "asNeeded" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "everyDays" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "maxPerDay" INTEGER,
ADD COLUMN     "reminders" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "stockAlertDays" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "stockUnits" DOUBLE PRECISION,
ADD COLUMN     "unitsPerDose" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN     "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- CreateTable
CREATE TABLE "MedicationDose" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "medicationId" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3),
    "takenAt" TIMESTAMP(3),
    "status" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MedicationDose_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HealthSettings" (
    "userId" TEXT NOT NULL,
    "calendarName" TEXT,
    "calendarReminders" INTEGER[] DEFAULT ARRAY[1440, 120]::INTEGER[],
    "disabledReminders" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "quietStart" TEXT,
    "quietEnd" TEXT,
    "waterGoalMl" INTEGER,
    "goals" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HealthSettings_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "MedicationDose_userId_createdAt_idx" ON "MedicationDose"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MedicationDose_medicationId_scheduledAt_key" ON "MedicationDose"("medicationId", "scheduledAt");

-- AddForeignKey
ALTER TABLE "MedicationDose" ADD CONSTRAINT "MedicationDose_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicationDose" ADD CONSTRAINT "MedicationDose_medicationId_fkey" FOREIGN KEY ("medicationId") REFERENCES "Medication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthSettings" ADD CONSTRAINT "HealthSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
