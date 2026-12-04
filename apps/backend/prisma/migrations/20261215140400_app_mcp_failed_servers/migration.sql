-- AlterTable
ALTER TABLE "AppMcpConnection" ADD COLUMN     "failedServers" TEXT[] DEFAULT ARRAY[]::TEXT[];
