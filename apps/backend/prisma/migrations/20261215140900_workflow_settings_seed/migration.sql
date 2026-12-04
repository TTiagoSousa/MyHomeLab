-- AlterTable
ALTER TABLE "Workflow" ADD COLUMN     "settings" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "WorkflowRun" ADD COLUMN     "parentRunId" TEXT,
ADD COLUMN     "seed" JSONB;
