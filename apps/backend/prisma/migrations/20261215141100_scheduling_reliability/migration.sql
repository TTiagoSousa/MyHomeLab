-- AlterTable
ALTER TABLE "AiCredential" ADD COLUMN     "budgetHardStop" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "CronJob" ADD COLUMN     "enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "failCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pausedReason" TEXT;

-- AlterTable
ALTER TABLE "DiskAlert" ADD COLUMN     "notifiedPercent" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "AgentSchedule" ADD COLUMN     "interruptRequeues" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "CronJobRun" (
    "id" TEXT NOT NULL,
    "cronJobId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "ok" BOOLEAN NOT NULL,
    "count" INTEGER,
    "error" TEXT,
    "trigger" TEXT NOT NULL DEFAULT 'schedule',

    CONSTRAINT "CronJobRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CronJobRun_cronJobId_startedAt_idx" ON "CronJobRun"("cronJobId", "startedAt");

-- AddForeignKey
ALTER TABLE "CronJobRun" ADD CONSTRAINT "CronJobRun_cronJobId_fkey" FOREIGN KEY ("cronJobId") REFERENCES "CronJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Os cron jobs com IA correm no mínimo de 6 em 6 horas: os que estavam mais apertados passam a 6 h.
UPDATE "CronJob" SET "intervalMinutes" = 360
WHERE "key" IN ('gmail.summary', 'gmail.rule_proposals')
  AND "intervalMinutes" > 0 AND "intervalMinutes" < 360;
