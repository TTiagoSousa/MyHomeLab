-- CreateTable
CREATE TABLE "PingResult" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "accountId" TEXT,
    "serverConnectionId" TEXT,
    "vmid" INTEGER,
    "up" BOOLEAN NOT NULL,
    "latencyMs" INTEGER,
    "error" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PingResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PingResult_userId_idx" ON "PingResult"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PingResult_workflowId_nodeId_key_key" ON "PingResult"("workflowId", "nodeId", "key");

-- AddForeignKey
ALTER TABLE "PingResult" ADD CONSTRAINT "PingResult_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;
