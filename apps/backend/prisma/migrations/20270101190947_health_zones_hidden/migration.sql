-- AlterTable
ALTER TABLE "HealthProfile" ADD COLUMN     "maxHeartRate" INTEGER;

-- AlterTable
ALTER TABLE "Workout" ADD COLUMN     "hidden" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "zonesMaxHr" INTEGER;
