-- AlterTable
ALTER TABLE "AppUpdate" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "pastStudies" JSONB,
ADD COLUMN     "workflowCleared" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "workflowId" TEXT,
ADD COLUMN     "workflowRunId" TEXT;
