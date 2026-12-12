-- AlterEnum
ALTER TYPE "AgentScheduleRepeat" ADD VALUE 'TASK_ENTERS';

-- AlterTable
ALTER TABLE "AgentSchedule" ADD COLUMN     "sourceId" TEXT,
ADD COLUMN     "triggerStateId" TEXT;

-- CreateIndex
CREATE INDEX "AgentSchedule_triggerStateId_idx" ON "AgentSchedule"("triggerStateId");

-- CreateIndex
CREATE INDEX "AgentSchedule_sourceId_idx" ON "AgentSchedule"("sourceId");

-- AddForeignKey
ALTER TABLE "AgentSchedule" ADD CONSTRAINT "AgentSchedule_triggerStateId_fkey" FOREIGN KEY ("triggerStateId") REFERENCES "BoardState"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentSchedule" ADD CONSTRAINT "AgentSchedule_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "AgentSchedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;
