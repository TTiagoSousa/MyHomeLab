-- DropForeignKey
ALTER TABLE "BoardTask" DROP CONSTRAINT "BoardTask_stateId_fkey";

-- DropForeignKey
ALTER TABLE "ServerCommand" DROP CONSTRAINT "ServerCommand_serverConnectionId_fkey";

-- DropForeignKey
ALTER TABLE "Service" DROP CONSTRAINT "Service_categoryId_fkey";

-- AlterTable
ALTER TABLE "ServerCommand" ALTER COLUMN "serverConnectionId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "BoardTaskModule_moduleId_idx" ON "BoardTaskModule"("moduleId");

-- CreateIndex
CREATE INDEX "ConnectedAccount_hostAccountId_idx" ON "ConnectedAccount"("hostAccountId");

-- CreateIndex
CREATE INDEX "ConnectedAccount_houseId_idx" ON "ConnectedAccount"("houseId");

-- CreateIndex
CREATE INDEX "ConnectedAccount_roomId_idx" ON "ConnectedAccount"("roomId");

-- CreateIndex
CREATE INDEX "DriveLink_projectId_idx" ON "DriveLink"("projectId");

-- CreateIndex
CREATE INDEX "ServiceMonitor_serverConnectionId_idx" ON "ServiceMonitor"("serverConnectionId");

-- CreateIndex
CREATE INDEX "TodoList_parentId_idx" ON "TodoList"("parentId");

-- CreateIndex
CREATE INDEX "TodoSyncItem_todoId_idx" ON "TodoSyncItem"("todoId");

-- CreateIndex
CREATE INDEX "Workout_parentId_idx" ON "Workout"("parentId");

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServerCommand" ADD CONSTRAINT "ServerCommand_serverConnectionId_fkey" FOREIGN KEY ("serverConnectionId") REFERENCES "ServerConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardTask" ADD CONSTRAINT "BoardTask_stateId_fkey" FOREIGN KEY ("stateId") REFERENCES "BoardState"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
