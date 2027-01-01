-- CreateEnum
CREATE TYPE "AiMode" AS ENUM ('CLAUDE_CODE', 'CLAUDE_API', 'MIXED');

-- AlterTable
ALTER TABLE "AiRouting" ADD COLUMN     "mode" "AiMode" NOT NULL DEFAULT 'CLAUDE_CODE';

-- As linhas antigas da API ficam fora de uso: o modo começa no Claude Code para todos.
UPDATE "AiCredential" SET "isActive" = false WHERE "provider" = 'CLAUDE_API';
UPDATE "AiCredential" SET "isActive" = true WHERE "provider" = 'CLAUDE_CODE';
