-- CreateEnum
CREATE TYPE "McpTransport" AS ENUM ('HTTP', 'STDIO');

-- AlterTable
ALTER TABLE "McpServer" ADD COLUMN     "args" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "command" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "env" TEXT,
ADD COLUMN     "transport" "McpTransport" NOT NULL DEFAULT 'HTTP';
