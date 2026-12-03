-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "memoryLearnedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "memoryTidiedAt" TIMESTAMP(3),
ADD COLUMN     "memoryTidyNote" JSONB;

-- AlterTable
ALTER TABLE "UserMemory" ALTER COLUMN "source" SET DEFAULT 'said';

-- As antigas "agent" eram ditas por ele numa conversa
UPDATE "UserMemory" SET "source" = 'said' WHERE "source" = 'agent';
